# API Routes — Photo Enhanced (comfy-photo-app)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service health (Supabase, Stripe, AI configuration status) |
| `GET` | `/api/auth/me` | Current signed-in account (aliased at `/api/auth/session`) |
| `POST` | `/api/auth/signup` | Create an account (Supabase Auth when configured, SQLite fallback; aliased at `/api/auth/register`) |
| `POST` | `/api/auth/signin` | Sign in to an account (aliased at `/api/auth/login`) |
| `POST` | `/api/auth/signout` | Sign out and clear session cookie (aliased at `/api/auth/logout`) |
| `GET` | `/api/billing/status` | Check signed-in user's paid subscription status from Supabase `subscriptions` |
| `POST` | `/api/billing/checkout` | Create a Stripe Checkout subscription session |
| `POST` | `/api/billing/webhook` | Receive Stripe webhooks and persist subscription status to Supabase |
| `POST` | `/api/bugs` | Submit a dashboard bug report (persisted to Supabase `bug_reports`) |
| `POST` | `/api/chat` | Ask the AI Support Chatbot via `src/ai/index.js` |
| `GET` | `/api/jobs` | List the signed-in user's ComfyUI photo edit jobs |
| `POST` | `/api/jobs` | Upload a photo + prompt and enqueue a job for `src/worker.js` |
| `GET` | `/api/jobs/:id` | Get a single job's status and metadata |
| `GET` | `/api/jobs/:id/image` | Stream the completed edited image from ComfyUI |
