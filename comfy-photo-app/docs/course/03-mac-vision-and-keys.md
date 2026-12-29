# Keys & local 3D face analyzer (`FaceEnhanced.app`)

Build the two local M3 Max foundations of the Swift Mac app: persistent API key storage (`KeyStore.swift`) and on-device 3D head-pose & video-frame processing (`FaceProfileAnalyzer.swift`).

By the end of this page your Mac remembers your API keys across launches and locally scores 10–15 reference photos by 3D head angle without uploading anything yet.

---

### Step 1: Never re-type API keys (`KeyStore.swift`)

When starting `FaceEnhancerModel.swift`, the first roadblock is key persistence. Pause and create `KeyStore.swift`:
- Saves Gemini, OpenAI, and ByteDance keys to `~/Library/Application Support/FaceEnhanced/keys.json` with owner-only `0600` permissions.
- `load()` runs automatically on app startup; `save(_:)` runs whenever a key changes; `revealFolder()` opens the folder in Finder.

### Step 2: Analyze 10–15 good photos & video frames locally (`FaceProfileAnalyzer.swift`)

Before sending anything to the cloud, your M3 Max does the heavy local prep for free:
- `analyzeReference(url:)` runs Apple Vision's `VNDetectFaceLandmarksRequest` (`detectPose`) and `VNDetectFaceCaptureQualityRequest` (`detectQuality`), tagging each photo as `Left angle`, `Front`, or `Right angle`.
- `selectBestReferences(from:matching:limit:)` compares every good photo's 3D `yaw` & `pitch` against your target bad photo/frame and selects the closest matches (up to 14).
- `extractVideoFrame(from:atSeconds:)` uses `AVAssetImageGenerator` to scrub `.mp4` / `.mov` videos.
- `writeMP4(frames:fps:outputURL:)` uses `AVAssetWriter` + `pixelBuffer` to encode enhanced video preview clips locally back to H.264 `.mp4`.

---

## Check

Verify your synced keys file exists with restricted `600` permissions:

```bash
ls -la "$HOME/Library/Application Support/FaceEnhanced/keys.json"
```

You should see `-rw-------` (owner read/write only).

---

**Previous:** [← Project setup](02-project-setup.md) · **Next:** [Cloud face-fitting engines →](04-mac-cloud-engines.md)
