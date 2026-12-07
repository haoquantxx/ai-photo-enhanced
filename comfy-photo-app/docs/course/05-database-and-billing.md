# Database, Auth & Stripe billing (`comfy-photo-app`)

Set up Supabase Postgres with Row-Level Security (`supabase/schema.sql`), hybrid Supabase/SQLite Auth (`src/services/auth.js`), and Stripe Checkout + Webhooks (`src/services/billing.js`).

By the end of this page your web portal tracks paid vs. free users in Supabase `public.subscriptions` while keeping `src/api/routes.js` 100% free of direct database imports.

---

### Step 1: Database (`src/db/database.js` & `supabase/schema.sql`)

- Local SQLite (`src/db/database.js`) queues offline studio jobs automatically.
- Supabase (`supabase/schema.sql` + `src/db/supabase-store.js`) stores `profiles`, `subscriptions`, `photo_jobs`, and `bug_reports` with `ENABLE` + `FORCE ROW LEVEL SECURITY`.

### Step 2: Hybrid Auth (`src/services/auth.js`)

`register`, `authenticate`, and `currentUser` use **Supabase Auth** automatically whenever `SUPABASE_URL` + `SUPABASE_ANON_KEY` are configured, and fall back to scrypt + SQLite when running offline. Note how `cookieValue(header)` safely handles `null` cookie headers (`String(header || "")`) so unauthenticated routes like `POST /api/bugs` never throw!

### Step 3: Paid User Loop (`src/integrations/payments/stripe.js` + `src/services/billing.js`)

- `POST /api/billing/checkout` → `billing.startCheckout(user)` → opens Stripe Checkout.
- `POST /api/billing/webhook` → `billing.handleWebhook(raw, sig)` → verifies HMAC signature → writes `active` / `canceled` into Supabase `public.subscriptions`.
- `GET /api/billing/status` → `billing.getBillingStatus(user)` → returns `{ status, paid: true/false }`.

---

## Check

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

You should see:
- `✔ src/api/routes.js does not import src/db directly (Architecture Rule #2)`
- `✔ supabase/schema.sql enables and forces row-level security on user tables`

---

**Previous:** [← Cloud face-fitting engines](04-mac-cloud-engines.md) · **Next:** [ComfyUI worker & AI support →](06-worker-and-support.md)
