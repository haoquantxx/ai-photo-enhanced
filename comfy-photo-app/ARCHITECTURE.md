# Architecture

## Request and job flow

1. `src/server.js` serves static pages and forwards `/api/*` requests to the route layer.
2. `src/api/routes.js` validates account/job requests and checks the signed-in session before user data is returned.
3. `src/services/` contains password/session and job rules. Passwords use Node's scrypt; only a hash of the random session token is stored in SQLite.
4. `src/db/` owns the local SQLite schema and query access.
5. A multipart photo upload is stored with a random filename in the private local upload directory; the job record begins in `queued` state.
6. `src/worker.js` atomically claims queued jobs and calls the ComfyUI integration.
7. `src/integrations/comfyui.js` uploads the source, patches the configured API workflow nodes, posts the prompt, tracks the progress socket, and returns the SaveImage output reference.
8. The browser polls the app job route. Completed output is streamed from ComfyUI only after checking the session owns the job.

## Boundaries

- The browser never talks directly to ComfyUI and does not receive its URL credentials.
- Workflow JSON and model weights are configuration/assets, not user-controlled request data.
- Original uploads stay in the local app only for the duration of processing. ComfyUI input/output retention follows the ComfyUI host's configuration.
- `src/storage/` and `src/jobs/` are reserved extension points for object storage and provider-independent job orchestration.
- SQLite and the single worker suit a local starter. For concurrent public use, add a shared database/queue, object storage, rate limits, observability, and operational recovery.

## ComfyUI connection

The adapter expects ComfyUI-compatible `/upload/image`, `/prompt`, `/ws`, and `/view` routes. It accepts an API-format workflow JSON object. Environment variables identify the node that receives the uploaded image and edit prompt and the node that emits the saved image. The workflow should be validated in ComfyUI before the app is connected.
