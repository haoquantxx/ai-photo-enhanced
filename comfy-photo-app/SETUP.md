# Setup guide

## 1. Prepare ComfyUI

Start a ComfyUI instance reachable from the machine running the worker. The default is `http://127.0.0.1:8188`. For remote ComfyUI, use a private network or authenticated reverse proxy and put its reachable base URL in `.env`; this starter does not add ComfyUI authentication headers or manage secrets for a proxy.

The worker needs the standard ComfyUI HTTP endpoints for image upload, workflow submission, progress WebSocket, and output retrieval. Keep the ComfyUI server off the public internet unless you separately configure access controls.

## 2. Configure the app

```bash
cd comfy-photo-app
cp .env.example .env
```

Set `SESSION_SECRET` to a long random value. `DATABASE_PATH` and `UPLOAD_DIR` default to `temp/`, which is ignored by Git. Adjust `MAX_UPLOAD_MB` for your available disk space and ComfyUI setup.

## 3. Install a model and check the workflow

Open `workflows/photo-edit-api.json`. Replace `YOUR_CHECKPOINT.safetensors` with an installed checkpoint visible to the `CheckpointLoaderSimple` node. This sample uses standard checkpoint, CLIP text encoder, VAE encode/decode, KSampler, and SaveImage nodes. It edits the whole image at denoise 0.35, so details and identity can change. It is a wiring example, not a tuned restoration recipe.

The app uses API-format workflow JSON (a map of node IDs to `class_type` and `inputs`). Export or prepare the workflow in API format, test it directly in ComfyUI, then set `COMFYUI_WORKFLOW_PATH`. Update the node ID settings in `.env` for the LoadImage, positive text encoder, optional negative text encoder, and SaveImage nodes. The output node must save an image. The positive text node must have a `text` input.

The starter template's IDs are image `1`, positive prompt `3`, negative prompt `4`, and output `9`. For Flux or another architecture, replace the template with a compatible graph and keep the same input/output node roles. See [ComfyUI API workflow documentation](https://docs.comfy.org/development/core-concepts/workflow) and [API quickstart](https://docs.comfy.org/development/api-development/overview).

## 4. Start the app and worker

Use two terminals in `comfy-photo-app`:

```bash
npm run dev
```

```bash
npm run worker
```

Visit <http://127.0.0.1:3030>, create a local account, choose a JPEG/PNG/WebP image, and submit an edit. The dashboard polls the job record. The worker uploads the image, submits the configured workflow, listens for the configured SaveImage node, and stores the output reference in SQLite. The result is served back through an authenticated app endpoint.

## Data and operations

- SQLite database: `temp/photo-studio.sqlite` by default.
- Temporary source images: `temp/uploads/`; removed after a job succeeds or fails.
- Generated results: remain in the configured ComfyUI output directory; the app fetches them from ComfyUI when the signed-in user opens a result.
- Back up the database if you need account/job history. Do not commit the database, photos, generated results, or `.env`.
- Stop both processes before moving or deleting the database and upload directory.

This starter is intended for a single trusted operator or private deployment. It does not include email verification/recovery, rate limiting, account deletion UI, remote storage, quotas, multi-worker coordination, or production deployment hardening. Add and review those before exposing it to untrusted users.
