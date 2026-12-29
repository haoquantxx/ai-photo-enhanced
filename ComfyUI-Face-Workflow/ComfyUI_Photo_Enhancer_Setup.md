# ComfyUI Photo Enhancement Workflow

Install ComfyUI-GGUF, add the Flux model files, then build and run an image-to-image enhancement workflow in ComfyUI.

## Environment and files

- ComfyUI installation: the local ComfyUI installation folder.
- Custom node: `ComfyUI-GGUF`
- Python dependencies: `gguf`, `sentencepiece`, and `protobuf`, installed into the Python environment used by that ComfyUI.
- Model files: `flux1-dev-Q4_K_S.gguf`, `t5-v1_1-xxl-encoder-Q5_K_M.gguf`, `clip_l.safetensors`, and `ae.safetensors`.
- Destination folders: Flux model in the folder scanned by its loader; T5 and CLIP-L in `models/text_encoders/`; VAE in `models/vae/`.
- Restart Comfy Desktop to load custom nodes; open a workflow; bypass the placeholder face LoRA until a real one is trained; load a photo; queue a run.

**Loader folder caveat:** The upstream ComfyUI-GGUF README says GGUF UNet files go in `ComfyUI/models/unet`, while newer ComfyUI installs and some node versions expose `models/diffusion_models`. Use the folder recognized by the model loader in your installed ComfyUI. The same applies to GGUF node names: upstream docs mention `Unet Loader (GGUF)` and GGUF CLIP loaders; exact labels depend on node and ComfyUI versions. Do not move a 6.8 GB model repeatedly based only on folder naming—select the loader and confirm the file appears.

## Recreate the Python/custom-node installation on macOS

Open Terminal and set `COMFY_ROOT` to the ComfyUI installation folder. Confirm the folder exists, then create `custom_nodes` if needed:

```bash
COMFY_ROOT="/path/to/ComfyUI"
test -d "$COMFY_ROOT" && echo "Found ComfyUI at $COMFY_ROOT"
mkdir -p "$COMFY_ROOT/custom_nodes"
```

Clone the upstream node into `custom_nodes` (skip `git clone` if that folder already exists):

```bash
git clone https://github.com/city96/ComfyUI-GGUF.git \
  "$COMFY_ROOT/custom_nodes/ComfyUI-GGUF"
```

Install dependencies with **the Python interpreter used by this ComfyUI installation**. Do not use an unrelated system Python or a different ComfyUI's interpreter. Set `COMFY_PYTHON` to the Python executable used by this ComfyUI installation:

```bash
COMFY_PYTHON="/absolute/path/to/the/python-used-by-this-ComfyUI"
"$COMFY_PYTHON" -m pip install --upgrade gguf sentencepiece protobuf
```

If you have identified the correct interpreter and want to install from the node's dependency file instead, run:

```bash
"$COMFY_PYTHON" -m pip install -r \
  "$COMFY_ROOT/custom_nodes/ComfyUI-GGUF/requirements.txt"
```

The upstream project documents cloning into `ComfyUI/custom_nodes`, installing `gguf`, and restarting ComfyUI. Its package metadata also lists `sentencepiece` and `protobuf`. Check the current instructions before installing: [ComfyUI-GGUF installation and usage](https://github.com/city96/ComfyUI-GGUF#installation).

### How to identify ComfyUI's Python

The path varies by installation method and can change between Comfy Desktop releases. Use Comfy Desktop's own documentation/logs or launch configuration to identify the Python runtime belonging to the installation above. Then verify it before installing:

```bash
"$COMFY_PYTHON" --version
"$COMFY_PYTHON" -m pip --version
```

After installation, check imports using that same interpreter:

```bash
"$COMFY_PYTHON" -c 'import gguf, sentencepiece, google.protobuf; print("GGUF dependencies import successfully")'
```

If the import check fails, stop and resolve the Python/environment mismatch before launching ComfyUI. A successful pip install into some other Python does not make the custom node available to Comfy Desktop.

## Download and place the model files

The following commands download the GGUF weights from the upstream `city96` model repositories, CLIP-L from the Comfy community text encoder repository, and the VAE from the FLUX.1-dev repository. FLUX.1-dev is subject to its license; the repository may require you to accept the terms and sign in before downloading. Check each repository's current license and access requirements.

Create the target folders. The GGUF loader version may expect `models/unet` rather than `models/diffusion_models`; create both and place the GGUF model in the folder detected by the loader.

```bash
COMFY_ROOT="/path/to/ComfyUI"
mkdir -p "$COMFY_ROOT/models/diffusion_models" \
         "$COMFY_ROOT/models/unet" \
         "$COMFY_ROOT/models/text_encoders" \
         "$COMFY_ROOT/models/vae"
```

Download the 4-bit Flux model and quantized T5 encoder:

```bash
curl -L --fail --retry 3 \
  "https://huggingface.co/city96/FLUX.1-dev-gguf/resolve/main/flux1-dev-Q4_K_S.gguf" \
  -o "$COMFY_ROOT/models/unet/flux1-dev-Q4_K_S.gguf"

curl -L --fail --retry 3 \
  "https://huggingface.co/city96/t5-v1_1-xxl-encoder-gguf/resolve/main/t5-v1_1-xxl-encoder-Q5_K_M.gguf" \
  -o "$COMFY_ROOT/models/text_encoders/t5-v1_1-xxl-encoder-Q5_K_M.gguf"
```

Download CLIP-L and the VAE:

```bash
curl -L --fail --retry 3 \
  "https://huggingface.co/comfyanonymous/flux_text_encoders/resolve/main/clip_l.safetensors" \
  -o "$COMFY_ROOT/models/text_encoders/clip_l.safetensors"

curl -L --fail --retry 3 \
  "https://huggingface.co/black-forest-labs/FLUX.1-dev/resolve/main/ae.safetensors" \
  -o "$COMFY_ROOT/models/vae/ae.safetensors"
```

If the FLUX.1-dev download returns an authorization error, accept the license on the model page and authenticate with Hugging Face, then retry using its supported download method. Do not save an HTML error page under a `.safetensors` filename. The city96 model cards list the Q4 file at about 6.81 GB and T5 Q5_K_M at about 3.39 GB. See [Flux GGUF model card](https://huggingface.co/city96/FLUX.1-dev-gguf) and [T5 GGUF model card](https://huggingface.co/city96/t5-v1_1-xxl-encoder-gguf).

Verify the files exist and are non-empty:

```bash
ls -lh "$COMFY_ROOT/models/unet/flux1-dev-Q4_K_S.gguf" \
       "$COMFY_ROOT/models/text_encoders/t5-v1_1-xxl-encoder-Q5_K_M.gguf" \
       "$COMFY_ROOT/models/text_encoders/clip_l.safetensors" \
       "$COMFY_ROOT/models/vae/ae.safetensors"
```

The command above checks that the files exist and shows their sizes; it does not prove their integrity. For stronger verification, compare SHA-256 to a trusted checksum published by the model host when one is available.

## Restart and prove ComfyUI can see the installation

1. Quit Comfy Desktop fully, then reopen it. A browser refresh alone does not import newly installed Python custom nodes.
2. Open the node search menu and look for `Unet Loader (GGUF)` (or the equivalent name shown by the installed version) and the GGUF DualCLIP loader. If they are missing, inspect ComfyUI's startup log for an import error, verify the custom-node directory and Python environment, then resolve that error and restart again.
3. Open the GGUF loader's model dropdown. Confirm it lists `flux1-dev-Q4_K_S.gguf`. If it does not, move the file into the model directory the loader scans (upstream default: `models/unet`) or configure the ComfyUI model path, then restart/rescan.
4. Check the text encoder dropdown for the T5 GGUF and CLIP-L files; check the VAE dropdown for `ae.safetensors`.
5. Keep the full-precision `UNETLoader` / `DualCLIPLoader` nodes from the repository JSON only if they point to compatible files. For this GGUF setup, replace them with the GGUF model loader and GGUF-aware text encoder loader and rewire the outputs.

## Run a first test before training the face LoRA

The starter JSON in this repository is not the image-to-image template in this guide. Open it only as a starting point for model/prompt concepts, then add the photo input path described below.

1. Bypass or remove the LoRA node while `YOUR_FACE_LORA.safetensors` is still a placeholder. In ComfyUI, select the node and use the bypass command from the context menu; keyboard shortcuts may vary. Bypassing a node with an invalid placeholder file may not work if ComfyUI validates that missing filename anyway, so remove the node or choose a real compatible LoRA if bypassing still reports a missing file.
2. Add `Load Image` and select one test photo.
3. Add `VAE Encode`; connect the image and VAE into it, then connect its latent output to the sampler. This step is essential: the current JSON's `EmptySD3LatentImage` creates a new image and does not edit the photo.
4. Set sampler denoise around `0.30` for a conservative first test. The JSON's denoise is `1`, suitable for its blank-canvas generation setup, not this photo-editing test.
5. Connect model, prompt conditioning, latent, sampler, VAE decode, and save image as described in the node guide below. Queue the prompt once.
6. Inspect the ComfyUI console/log if the job fails. Keep the source photo; generated results are new files and may change identity or details.

The repository starter workflow is `Flux_Face_LoRA_Mac_Test.json`. It does not include a photo input path. Build the image-to-image graph by following the steps below, then save it as a separate workflow in ComfyUI.

## First: understand what the existing workflow does

The repository file [`Flux_Face_LoRA_Mac_Test.json`](Flux_Face_LoRA_Mac_Test.json) is a **text-to-image test**. It has an empty portrait canvas (`EmptySD3LatentImage`) and no `Load Image` node, so it cannot load or preserve a source photo. It is useful for checking a compatible Flux model and LoRA, but it does not perform photo editing.

The workflow described here fixes that central difference: the source photo is encoded into a latent and sent to the sampler. In ComfyUI, a wire carries typed data between nodes; the sampler needs a model, positive and negative conditioning, and a latent image. The decoded image goes to the save node.

## What you are building

```mermaid
flowchart LR
    U[UNETLoader or compatible GGUF loader] --> L[LoraLoader, optional]
    L --> K[KSampler: model]
    C[DualCLIPLoader] --> L
    L --> P[CLIP Text Encode: positive]
    L --> N[CLIP Text Encode: negative, usually blank for Flux]
    P --> G[FluxGuidance]
    G --> K
    N --> K
    I[Load Image] --> S[Image Scale, optional]
    S --> E[VAE Encode]
    V[VAELoader] --> E
    E --> K
    K --> D[VAE Decode]
    V --> D
    D --> O[Save Image]
```

This is the basic **whole-image img2img** path. It is not a face-only retouch: the sampler can alter any part of the image. A mask-based inpaint workflow is a separate next step.

## Before you build: check the model files

ComfyUI workflows store references to model files; they usually do not contain the weights. A loader that points to a missing file will prevent the workflow from running.

For the GGUF setup, use these files:

- Flux.1-dev Q4 GGUF in the diffusion model folder used by the installed GGUF node.
- T5 Q5 GGUF and `clip_l.safetensors` in the text encoder folder.
- `ae.safetensors` in the VAE folder.
- ComfyUI-GGUF installed and loaded by the **same ComfyUI installation** that opens the workflow.

Folder names and loader node labels can vary with the ComfyUI version and extension. Check the installed node's instructions and the model folder path shown by ComfyUI. Confirm the files are present, valid, and visible to the running installation.

The standard `UNETLoader` and `DualCLIPLoader` in the current JSON are not GGUF loaders. For a GGUF build, use the matching GGUF loader nodes and select the exact filenames they detect. Do not assume an ordinary loader can open a GGUF file.

## Build the canvas in five sections

Arrange nodes left to right. Names below are common ComfyUI node names; extensions or versions may show slightly different labels.

### 1. Load the model components

Add:

1. A Flux model loader (`UNETLoader` for a supported standard checkpoint, or the matching GGUF model loader).
2. A Flux text encoder loader (`DualCLIPLoader` or matching GGUF text encoder loader). Select CLIP-L and T5, and set the type to Flux if that option is present.
3. A VAE loader and choose `ae.safetensors`.
4. Optionally, a LoRA loader between the model and text encoder loaders and the sampler/prompt nodes.

Wire the model loader's `MODEL` to the LoRA loader's `model` input (if using a LoRA), then the LoRA loader's `MODEL` output to the sampler's `model` input. Wire the text encoder output to the LoRA loader's `clip` input; wire the LoRA loader's `CLIP` output to the prompt encoder nodes. If not using a LoRA, connect the model and text encoder outputs directly to their consumers.

**First-run advice:** Leave the LoRA out until the base photo-to-photo workflow runs. The JSON's placeholder `YOUR_FACE_LORA.safetensors` is not a real trained adapter. If the file is missing, bypass/remove the LoRA node or select an installed compatible LoRA. LoRA compatibility depends on the base model and loader; test it rather than assuming a Flux LoRA will work with every GGUF setup.

### 2. Load and prepare your photo

Add `Load Image`. Select a photo you have permission to edit. Optional: add an image scale node after it to reduce a very large input to a manageable size. Scaling to around one megapixel is a practical first test, not a fixed requirement; preserve the original separately.

Add `VAE Encode`. Connect:

- `Load Image` image output (or the scale node's image output) → `VAE Encode` pixels input.
- VAE loader output → `VAE Encode` VAE input.
- `VAE Encode` latent output → sampler's `latent_image` input.

This is the essential photo-preservation change from the current JSON. Do **not** use `EmptySD3LatentImage` for this path: that node starts from blank noise and generates a new image rather than encoding your photo.

### 3. Write the prompt

Add a positive `CLIP Text Encode` node and connect the text encoder (or LoRA text encoder output) to it. Describe the intended finish while explicitly asking to retain the person and composition. For example:

> natural photographic enhancement of [trigger token] person, preserve the same identity, face shape, expression, hairstyle, clothing, and composition; soft balanced light, clear eyes, realistic skin texture, natural color, subtle detail

Replace `[trigger token]` only if you have trained a LoRA with that token. Without a LoRA, remove it. A prompt cannot guarantee exact identity preservation; compare outputs with the source.

Add `FluxGuidance` after the positive conditioning and connect its output to the sampler's positive input. A value around **3.5** is a reasonable Flux starting point, but model and workflow variants differ.

For Flux, leave the negative prompt blank in the basic template. Flux workflows generally use the positive conditioning and guidance node; a negative prompt node may be redundant or behave differently depending on the implementation. If the sampler requires a negative conditioning input, connect a blank text-encode node as the starter JSON does.

### 4. Set the sampler for a gentle edit

Add `KSampler`. Connect:

- model → `model`
- guided positive conditioning → `positive`
- blank negative conditioning (if required) → `negative`
- VAE-encoded source image → `latent_image`

Start with roughly **20 steps**, `euler` sampler, `simple` scheduler, and **denoise 0.25–0.35**. The current JSON uses denoise 1 with an empty canvas, which is appropriate to its generation test but too high for a conservative photo edit. In img2img, denoise controls how much the source latent is changed: lower values tend to retain more of the source; higher values allow more redraw and can change identity, pose, or details. It is a tuning guide, not a guarantee.

Try the same photo at 0.25, 0.35, and 0.45 with other settings fixed. Keep a copy of the source and compare crops of the face, hairline, and background. If the person changes too much, lower denoise and simplify the prompt.

### 5. Decode and save

Add `VAE Decode` and `Save Image`. Connect sampler latent → `VAE Decode` samples; VAE loader → `VAE Decode` VAE; decoded image → `Save Image` images. Run the queue. ComfyUI normally writes the output under its configured output directory. Confirm the result before replacing or deleting any original.

## How to recreate the graph from the current JSON

1. Import `Flux_Face_LoRA_Mac_Test.json` into ComfyUI and save a copy under a new name, such as `Face_Photo_Enhance_Img2Img`.
2. Keep the model, text encoder, VAE, prompts, guidance, decode, and save sections only if their loaders match your installed model format.
3. Remove `EmptySD3LatentImage` from the active path.
4. Add `Load Image` → optional image scale → `VAE Encode`.
5. Wire the source latent into the sampler's `latent_image`; the prompt notes above into its conditioning; and begin with denoise about 0.3.
6. If no compatible face LoRA exists, bypass the LoRA node and remove the placeholder token from the prompt.
7. Save and queue a small test. If ComfyUI reports missing nodes, first confirm the extension is installed in the same ComfyUI environment and restart that application. If it reports missing models, check the loader's selected filename and the active installation's model folders.

## Reading the canvas and diagnosing common issues

| What you see | What it means / what to check |
|---|---|
| `Load Image` → `VAE Encode` → sampler | Your actual photo is the source being edited. If this wire is absent, the graph is not photo-to-photo. |
| `EmptySD3LatentImage` → sampler | Blank starting canvas; this is text-to-image generation. |
| Red/missing node after opening | Custom extension is absent, not loaded, or installed in a different ComfyUI environment. |
| Loader says a file is missing | The workflow references a filename that ComfyUI cannot find. Select the installed file or place it in the folder expected by that loader. |
| Output looks like a different person | Lower denoise, remove unsupported/overstrong identity prompts, and verify the correct LoRA and trigger token are being used. |
| Output is nearly unchanged | Increase denoise a little or adjust the prompt; change one setting at a time. |
| Mac slows down or runs out of memory | Reduce input resolution, close memory-heavy apps, use a compatible quantized model/loader, or move inference to Cloud. Actual memory use varies by model, node, resolution, and ComfyUI build. |

## What this template does not do

- It does not train a face LoRA. Training is a separate process and needs a dataset, a compatible trainer, and usually a cloud NVIDIA GPU for Flux.
- It does not guarantee an exact likeness or make every photo look better. Inspect and reject poor outputs.
- It does not perform face-only masking or video enhancement. Those need separate workflows.
- These instructions do not verify the installed files. Confirm the model files appear in ComfyUI's node menus before running the workflow.

## Safe, repeatable practice

Keep original photos untouched, use copies for experiments, and save results to a separate output folder. Use photos and face data only with services you trust; uploading to a cloud trainer or cloud inference service sends those images to that provider. Check its current privacy terms, retention settings, file-format requirements, and displayed cost before uploading or paying.

The simplest learning sequence is: first make the base model run without a LoRA, then confirm the source-image wire works, then tune denoise, and only after that add a compatible trained LoRA.
