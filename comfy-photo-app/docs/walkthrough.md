# Chronological Build Journal — Photo Enhanced (Web Studio + FaceEnhanced Mac App)

> **How to read this notebook:** Read it top to bottom like sitting next to a developer building **Photo Enhanced** from an empty folder. Every time we start typing **File A** and hit a wall because it needs **File B**, we **pause File A**, build **File B** (explaining every function in it), and then **return to File A** to plug it in!

---

## Part A: Building the Native Mac App (`../mac-photo-enhancer/FaceEnhanced.app`)

### Session 1: Starting the Mac App UI & Immediately Hitting 3 Dependencies

1. **Create `Package.swift`** targeting `macOS 14+` with zero external Swift dependencies.
2. **Open `FaceEnhancedApp.swift` (Attempt #1)**
   - We start sketching the split-view window (left: photo/video preview, right: controls).
   - **Roadblock #1:** A SwiftUI View shouldn't hold business logic or network code — it needs an `@ObservableObject` brain (`FaceEnhancerModel`).
   - **Pause `FaceEnhancedApp.swift` → Start `FaceEnhancerModel.swift`.**

3. **Open `FaceEnhancerModel.swift` (Attempt #1) — Hit Roadblocks #2, #3, and #4!**
   - As soon as we write `init()`, we realize: *"Nobody wants to re-paste their Gemini/OpenAI/ByteDance API key every launch!"*
   - **Pause `FaceEnhancerModel.swift` → Build `KeyStore.swift` (3 functions):**
     - `load()` — Reads `~/Library/Application Support/FaceEnhanced/keys.json` on startup.
     - `save(_ keys)` — Writes keys atomically and sets `chmod 0600` (owner-only).
     - `revealFolder()` — Opens the keys folder in Finder.
   - Back in `FaceEnhancerModel.swift`, we start writing `chooseReferencePhotos()` and `chooseVideo()` — and hit **Roadblock #3**: we need Apple Vision to measure 3D head angles on the 10–15 good photos and `AVFoundation` to grab video frames and export `.mp4`!
   - **Pause `FaceEnhancerModel.swift` → Build `FaceProfileAnalyzer.swift` (10 functions):**
     1. `detectPose(in:)` & `detectQuality(in:)` — Apple Vision `VNDetectFaceLandmarksRequest` + `VNDetectFaceCaptureQualityRequest` running on your M3 Max Neural Engine.
     2. `makeThumbnail(from:maxDimension:)` — Resizes images cleanly.
     3. `analyzeReference(url:)` — Calls `detectPose`, `detectQuality`, and `makeThumbnail` to tag each good photo as `Left angle`, `Front`, or `Right angle`.
     4. `analyzeTarget(image:)` — Measures the bad photo/video frame's exact `yaw`/`pitch`/`roll`.
     5. `selectBestReferences(from:matching:limit:)` — Picks the closest angle-matched photos (up to 14) from your 10–15 good photos!
     6. `jpegData(from:maxDimension:quality:)` — Compresses images cleanly for fast cloud upload.
     7. `extractVideoFrame(from:atSeconds:)` — Uses `AVAssetImageGenerator` to pull any frame from `.mp4`/`.mov`.
     8. `pixelBuffer(from:width:height:)` & `writeMP4(frames:fps:outputURL:)` — Encodes enhanced frames back into an H.264 `.mp4` clip locally on your Mac.
   - Back in `FaceEnhancerModel.swift`, we write `runSingleFrameEnhance()` — and hit **Roadblock #4**: we need the actual cloud & local network clients!
   - **Pause `FaceEnhancerModel.swift` → Build `CloudFaceClient.swift` (6 functions) & `ComfyUIClient.swift` (10 functions):**
     - `CloudFaceClient.swift`: `buildIdentityFittingPrompt(...)` (tells the model: *do NOT generate from scratch; keep Image 1's background/lighting/expression/angle 100% intact and fit the face from Images 2–N*), `enhanceWithGemini(...)` (`gemini-nano-banana-2.1` / `gemini-3-pro-image`), `enhanceWithOpenAI(...)` + `appendField` + `appendImage` (`gpt-image-2` `/v1/images/edits`), `enhanceWithByteDance(...)` (`Seedream` via BytePlus Global or Volcengine CN).
     - `ComfyUIClient.swift`: `checkConnection`, `enhance`, `loadWorkflow`, `patch`, `upload`, `download`, `endpoint`, `websocketEndpoint`, `validate`, `appendUTF8`.

4. **Jump back and finish `FaceEnhancerModel.swift`, `ConnectionSettingsView.swift`, and `FaceEnhancedApp.swift`!**
   - **`FaceEnhancerModel.swift` (13 functions):** `init` + `persistKeys`, `chooseReferencePhotos`, `clearReferences`, `choosePhoto`, `chooseVideo`, `loadVideoFrame(at:)`, `chooseWorkflow`, `checkConnection`, `enhance`, `enhanceVideoPreviewClip`, `runSingleFrameEnhance`, `saveResult`, `saveExportedVideo`.
   - **`ConnectionSettingsView.swift`:** Engine picker, API key fields, 1-click presets (`Nano Banana 2.1`, `Nano Banana Pro`, `GPT Image 2`, `BytePlus Global`, `Volcengine CN`), reference-count stepper (1–14), and **Open Keys Folder** button.
   - **`FaceEnhancedApp.swift`:** Final split-view window with Original/Enhanced toggle, video scrubber, reference thumbnail strip, and Face Fit buttons.
   - Run `./build.sh && ./package-app.sh` → produces `FaceEnhanced.app` and `FaceEnhanced-macOS.zip` (copied into `comfy-photo-app/public/downloads/`!).

---

## Part B: Building the Web Marketing Site, Paid User DB & Cloud Studio (`comfy-photo-app/`)

### Session 2: Starting `src/server.js` & Hitting Dependencies in Order

5. **Create `package.json` (`"type": "module"`, `dev`, `start`, `worker`, `test`) and link `.env -> ../../.env`.**
6. **Open `src/server.js` (Attempt #1) — Pause to build `src/lib/config.js`** (exports `host`, `port`, `secret`, `database`, `comfyUrl`, `maxUpload`, `root`).
7. **Pause to build Databases (`src/db/` + `supabase/schema.sql`):**
   - `src/db/migrations/001_initial.sql` + `src/db/database.js` (local SQLite).
   - `supabase/schema.sql` (`profiles`, `subscriptions`, `photo_jobs`, `bug_reports` with RLS enabled & forced).
   - `src/db/supabase-store.js`: `isJwt`, `createSupabaseStore`, `configured`, `request`, `authRequest`, plus `authSignup`, `authSignin`, `authGetUser`, `addBugReport`, `getSubscription`, `saveSubscription`.
8. **Pause to build Storage, Integrations & AI:**
   - `src/storage/uploads.js`: `isAllowedImageType(mimeType)`, `removeUpload(filePath)`.
   - `src/integrations/comfyui.js`: `checked`, `submitJob`, `waitForOutput` + `finish`.
   - `src/integrations/payments/stripe.js`: `createCheckoutSession`, `verifyWebhook`.
   - `src/ai/index.js`: `settings()`, `chat({ message, provider, fetchImpl })` (single `switch` for `openai`, `anthropic`, `gemini`).
9. **Build the Service Layer (`src/services/`) so `routes.js` obeys Architecture Rule #2:**
   - `src/services/auth.js`: `hash`, `cookieValue`, `register`, `authenticate`, `createSession`, `currentUser`, `clearSession` (uses Supabase Auth when configured, SQLite offline).
   - `src/services/jobs.js`: `createJob`, `getJob`, `listJobs`.
   - `src/services/billing.js`: `getBillingStatus`, `startCheckout`, `handleWebhook`, `isSupabaseConfigured`.
   - `src/services/support.js`: `submitBug`, `askSupport`, `isAiConfigured`.
10. **Build the Background Worker (`src/jobs/handlers/comfy-edit.js` → `src/worker.js`):**
    - `comfy-edit.js`: `handleComfyEdit(job)` (runs `submitJob` → `waitForOutput` → `removeUpload`).
    - `worker.js`: `runOnce()`, `startWorker()`.
11. **Return and finish `src/api/routes.js` (`json`, `originAllowed`, `bodyJson`, `route`) and `src/server.js`** (redirects `/signin` & `/signup`, buffers `/api/*` into Web `Request` objects, serves `public/` + `FaceEnhanced-macOS.zip`).

### Session 3: Building the Website (`public/`) & Running Tests (`tests/`)

12. **Clone `music-migrate`'s design tokens** into `public/css/landing.css`, `auth.css`, and `app.css`.
13. **Build HTML & JS in order:**
    - `public/index.html` + `public/js/landing.js` (Marketing page, Pricing, and Mac App Download button).
    - `public/auth.html` + `public/js/auth-ui.js` (`loadAccountMenu`, `initAuthForm`, `syncMode`).
    - `public/dashboard.html` + `public/js/dashboard.js` (`renderJobs`, `refreshJobs`, `init`, `toggle` — ComfyUI photo uploader, live Plan status + Upgrade Pro Stripe button, Bug Report modal, and Floating AI Support Chat widget).
    - `public/privacy.html`, `public/terms.html`, and legacy `public/js/site.js` (`api`, `message`, `loadJobs`).
14. **Run `npm test`** → **6/6 tests passing**!
