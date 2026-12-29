# Face Enhanced for Mac

A native SwiftUI photo app that sends a selected portrait to a ComfyUI workflow and lets you compare and save the result. It follows the GeoTeleport Mac app structure: a Swift Package, a compact split-view window, a `@MainActor` observable view model, and a script that assembles a signed `.app` bundle.

## Build

Requires macOS 14 or newer and Xcode / Swift command-line tools.

```sh
cd mac-photo-enhancer
./build.sh
open FaceEnhanced.app
```

The prebuilt app bundle is also available as [FaceEnhanced-macOS.zip](FaceEnhanced-macOS.zip).

Start ComfyUI first, then use the sliders button to set its address. The app bundles an API-format Flux face img2img sample; install compatible model and LoRA files or select your own tested API-format workflow in settings. The sample has placeholder model, LoRA, and trigger-word values until you update them.

The app sends the selected image to the ComfyUI address shown in the controls, listens for that workflow to finish, previews the generated image, and saves it to a location you choose. It does not train a LoRA or automatically detect/crop a face. The bundled img2img graph can change the full image; use a compatible masked/inpaint workflow when you need edits limited to facial areas.

See [SETUP.md](SETUP.md) for ComfyUI configuration and workflow node mapping.
