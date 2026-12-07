# ComfyUI worker & AI support

Separate heavy ComfyUI photo processing into `src/worker.js`, clean up temp uploads automatically with `src/storage/uploads.js`, and wire `/api/bugs` + `/api/chat` via `src/ai/index.js`.

By the end of this page photo jobs process asynchronously in a dedicated worker and users can submit bugs or chat with the AI support assistant.

---

### Step 1: Safe upload cleanup (`src/storage/uploads.js`)

- `isAllowedImageType(mimeType)` allows only JPEG, PNG, and WebP.
- `removeUpload(filePath)` deletes temporary input files immediately after ComfyUI finishes so private photos don't linger on disk.

### Step 2: Handler & Worker (`comfy-edit.js` → `src/worker.js`)

- `src/integrations/comfyui.js` (`submitJob`, `waitForOutput`) uploads to ComfyUI and listens over WebSocket until `SaveImage` finishes.
- `src/jobs/handlers/comfy-edit.js` (`handleComfyEdit(job)`) runs ComfyUI inside `try { ... } finally { await removeUpload(job.input_path); }`.
- `src/worker.js` (`runOnce`, `startWorker`) claims queued jobs from SQLite and updates them to `complete` or `failed`.

### Step 3: Support & AI (`src/ai/index.js` + `src/services/support.js`)

- `src/ai/index.js` routes support questions through a single `switch` (`openai`, `anthropic`, `gemini`, or safe fallback).
- `src/services/support.js` wires `POST /api/bugs` (persists to Supabase `public.bug_reports`) and `POST /api/chat`.

---

## Check

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

You should see `✔ POST /api/bugs and POST /api/chat work through route()`.

---

**Previous:** [← Database, Auth & Stripe billing](05-database-and-billing.md) · **Next:** [Website, dashboard & tests →](07-website-and-tests.md)
