# Architecture

## Native app structure

- `FaceEnhancedApp.swift` creates the macOS SwiftUI window and split-view interface, following the GeoTeleport `WindowGroup` and side-panel layout.
- `FaceEnhancerModel.swift` is the `@MainActor` observable state coordinator. It handles photo selection, app preferences, progress, errors, and saving results.
- `ComfyUIClient.swift` owns ComfyUI HTTP and WebSocket requests, workflow patching, image upload, and result download.
- `ConnectionSettingsView.swift` configures the server, API workflow, and node IDs.
- `Resources/face-enhance-api.json` is a sample Flux img2img API prompt adapted from the repository's face-LoRA graph.
- `build.sh` compiles with Swift Package Manager and assembles a macOS app bundle, following the existing Mac project's build pattern.

## Image flow

1. The user chooses a local image through `NSOpenPanel`.
2. The Mac app loads the API-format workflow JSON and replaces the configured LoadImage, text prompt, and KSampler denoise values.
3. It uploads the selected image to the configured ComfyUI `/upload/image` endpoint.
4. It opens `/ws`, queues the prompt at `/prompt`, and waits for the configured SaveImage node.
5. It downloads the output from `/view`, displays an original/result comparison, and saves only when the user chooses a destination.

The local photo is sent directly to ComfyUI. It is not uploaded to the web app, SQLite database, or another hosted processing API by this native client.

## Workflow limits

API node IDs and model names vary between ComfyUI installations. Settings expose the four node IDs that the app patches or observes. Workflows should use a LoadImage-compatible `image` input, a text node with a `text` input, a sampler with a `denoise` input, and a SaveImage-like output that emits an image. The bundled workflow operates on the whole image. Face-only enhancement requires a tested face-detection, mask, or inpaint workflow.
