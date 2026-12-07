# Database Setup — Photo Enhanced (FaceEnhanced Mac App & Studio)

This guide walks through setting up **Supabase (PostgreSQL)** for **Photo Enhanced** (`comfy-photo-app` + `FaceEnhanced.app`). Local SQLite (`src/db/database.js`) handles offline studio job queuing, while **Supabase** serves as the cloud system of record for accounts, paid-user subscriptions, job history, and bug reports.

---

## 1. Why We Need a Database

- **Know who is a paid user** (`public.subscriptions` updated by Stripe webhooks) so both the web studio and `FaceEnhanced.app` can verify active Pro access via `GET /api/billing/status`.
- **Manage user accounts** (`public.profiles` + Supabase Auth).
- **Track photo enhancement jobs** (`public.photo_jobs`) executed by `src/worker.js`.
- **Log dashboard bug reports** (`public.bug_reports`).

---

## 2. Create Your Supabase Project

1. Go to [supabase.com](https://supabase.com) and click **New Project**.
2. Name the project `photo-enhanced`.
3. Set a strong database password and choose your region.

---

## 3. Apply the Schema (`supabase/schema.sql`)

1. Open **SQL Editor** in Supabase.
2. Paste [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**.

### Core Tables Created
| Table | Purpose | Access Rule (RLS) |
|---|---|---|
| `public.profiles` | User profile metadata linked to `auth.users` | Scoped to `auth.uid() = id` |
| `public.subscriptions` | Tracks `stripe_customer_id`, `stripe_subscription_id`, and paid `status` | Users can `SELECT` own row; server writes via `POST /api/billing/webhook` |
| `public.photo_jobs` | Tracks submitted photo prompts, status, and output filenames | Scoped to `auth.uid() = user_id` |
| `public.bug_reports` | Bug reports submitted via `POST /api/bugs` | Scoped to `auth.uid() = user_id` |

---

## 4. Security & Network Restrictions

1. **Row-Level Security (RLS):** Enabled and forced on every table.
2. **Privacy First:** Source reference photos stay on your Mac; temporary studio uploads are automatically removed by `src/storage/uploads.js` after the worker finishes.
3. **Network Restrictions:** In Supabase **Settings → Database → Network Restrictions**, restrict direct Postgres access to your Mac and production server IPs.

---

## 5. Connect Your Local App (`.env`)

`ai photo enhanced/comfy-photo-app/.env` is linked to your shared master `/Users/hao/Desktop/.env`:

```bash
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your-publishable-or-anon-key
SUPABASE_SECRET_KEY=your-secret-or-service-role-key

STRIPE_SECRET_KEY=sk_live_or_test_...
STRIPE_PRICE_ID=price_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

---

## 6. Verify Everything Works

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
npm run dev      # Marketing site + Studio API (src/server.js)
npm run worker   # ComfyUI job worker (src/worker.js)
```
