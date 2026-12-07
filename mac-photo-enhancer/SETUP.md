# Setup guide

## Requirements

- macOS 14 or newer
- Xcode or the Swift command-line tools
- ComfyUI running on the Mac or on a trusted server reachable from it
- A tested ComfyUI API-format workflow with the models and custom nodes it needs

## Build and launch

```sh
cd mac-photo-enhancer
./build.sh
open FaceEnhanced.app
```

`./package-app.sh` builds a ZIP for moving the app to another Mac. The local bundle uses ad-hoc code signing and is not notarized.

## Connect to ComfyUI

1. Start ComfyUI. For a local instance, the default URL is `http://127.0.0.1:8188`. For a remote host, use HTTPS and configure access controls.
2. Open Face Enhanced and select the sliders button in the preview header.
3. Enter the ComfyUI URL and select **Check connection**.
4. Use the bundled API workflow or select another workflow exported in API format.
5. Set the node IDs for the LoadImage node, positive CLIP text node, KSampler, and SaveImage node. The bundled workflow uses IDs `8`, `5`, `10`, and `12`.

The bundled Flux workflow is based on `ComfyUI-Face-Workflow/Flux_Face_LoRA_Mac_Test.json` but changes the empty latent into a LoadImage → VAEEncode path so it edits the selected photo. Replace `YOUR_FACE_LORA.safetensors` with your trained identity adapter and enter its trigger word in the app. Clear the trigger word if your workflow does not use a LoRA. Confirm every model filename appears in ComfyUI, then run the workflow once from ComfyUI itself before using it in the Mac app.

The sample uses standard Flux loader nodes and filenames. Your ComfyUI setup may instead use GGUF loaders or different node IDs; export a matching API workflow and choose it in app settings. The identity LoRA must match the base model and loader. The strength slider updates the KSampler `denoise` input. Lower values generally retain more of the input; they do not guarantee identity preservation.

## Privacy and storage

- The app does not make a ComfyUI connection until you use **Check connection** or start an edit.
- The image is uploaded directly from the Mac app to the configured ComfyUI server. It is not relayed through the earlier Node photo prototype.
- ComfyUI controls the retention of uploaded inputs and generated outputs. Review its host and storage settings before sending face photos.
- Enhanced images are previewed in memory and written only when you select **Save enhanced photo**.
- Face Enhanced does not store an account, job database, or local image history.
- For private face photos, keep ComfyUI bound to localhost or behind access controls you trust. Do not expose an unauthenticated ComfyUI port to the public internet.
