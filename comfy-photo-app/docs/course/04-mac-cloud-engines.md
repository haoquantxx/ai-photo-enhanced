# Cloud face-fitting engines (`FaceEnhanced.app`)

Wire up **Google Gemini (Nano Banana 2.1 / Pro)**, **OpenAI (GPT Image 2)**, **ByteDance (Seedream)**, and **Local ComfyUI**, then compile and package `FaceEnhanced.app`.

By the end of this page you have a signed macOS app ready to test on your 10–15 good photos + bad photo + bad video, and `FaceEnhanced-macOS.zip` published to the website.

---

### Step 1: Strict identity-preserving edits (`CloudFaceClient.swift`)

We do **not** generate images from scratch. `buildIdentityFittingPrompt(...)` instructs the cloud model:
- **Image 1** is the bad target photo or video frame. Keep its exact background, clothing, hair silhouette, head angle (`yaw`/`pitch`/`roll`), expression, and lighting 100% unchanged.
- **Images 2–N** are the closest angle-matched photos from your 10–15 good references. Fit that authentic facial identity naturally onto Image 1.

Three cloud engines are supported side by side:
- `enhanceWithGemini(...)` — `gemini-nano-banana-2.1` / `gemini-3-pro-image` (up to 14 reference images).
- `enhanceWithOpenAI(...)` — `POST /v1/images/edits` with `gpt-image-2` (`multipart/form-data` `image[]`).
- `enhanceWithByteDance(...)` — ByteDance `Seedream` via BytePlus Global or Volcengine CN Ark API.

### Step 2: Wire the ViewModel & SwiftUI Window

- `FaceEnhancerModel.swift` connects `KeyStore`, `FaceProfileAnalyzer`, `CloudFaceClient`, and `ComfyUIClient` (`enhance()` for single photos/frames, `enhanceVideoPreviewClip()` for 3-second `.mp4` clips).
- `ConnectionSettingsView.swift` gives 1-click model presets, a 1–14 reference-count stepper, and **Open Keys Folder**.
- `FaceEnhancedApp.swift` renders the split-view window with Original/Enhanced toggle and video scrubber.

---

## Check

Compile, sign, package, and publish the Mac app to the web site's `downloads/` folder:

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/mac-photo-enhancer"
./build.sh && ./package-app.sh
cp FaceEnhanced-macOS.zip ../comfy-photo-app/public/downloads/FaceEnhanced-macOS.zip
```

Expected output: `Build complete!` followed by `==> Built .../FaceEnhanced.app`.

---

**Previous:** [← Keys & local 3D face analyzer](03-mac-vision-and-keys.md) · **Next:** [Database, Auth & Stripe billing →](05-database-and-billing.md)
