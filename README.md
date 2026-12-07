# AI Photo Enhanced

Project files for AI-assisted photo workflows.

## ComfyUI face workflow

The starter workflow and setup guide are in [`ComfyUI-Face-Workflow`](ComfyUI-Face-Workflow/README.md). The JSON graph is [`Flux_Face_LoRA_Mac_Test.json`](ComfyUI-Face-Workflow/Flux_Face_LoRA_Mac_Test.json).

For the setup commands, model downloads, GGUF node installation, and photo-to-photo workflow instructions, see [`ComfyUI_Photo_Enhancer_Setup.md`](ComfyUI-Face-Workflow/ComfyUI_Photo_Enhancer_Setup.md).

Import the JSON file into ComfyUI to inspect or edit the graph. Model weights, reference photos, target media, and generated outputs are not included; keep them local and out of Git.

## AI Photo Enhanced web app

The Next.js application scaffold is in [`web`](web/README.md). It includes the current app setup and service integration notes.

A separate self-hosted photo studio with a marketing site, SQLite job database, and ComfyUI worker is in [`comfy-photo-app`](comfy-photo-app/README.md). Start with its setup guide to connect a tested ComfyUI workflow.

The native SwiftUI face-enhancement app is in [`mac-photo-enhancer`](mac-photo-enhancer/README.md). It follows the GeoTeleport Mac project's Swift Package and split-view app structure, and sends photos directly to a ComfyUI workflow. The built [Mac app ZIP](mac-photo-enhancer/FaceEnhanced-macOS.zip) is ready to try after configuring ComfyUI and its model files.

## Status

The native Mac app builds and packages successfully; it needs a working ComfyUI model/LoRA configuration to process portraits. The self-hosted web app and the existing `web` scaffold remain separate prototypes.
