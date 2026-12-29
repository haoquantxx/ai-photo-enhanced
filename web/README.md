# AI Photo Enhanced web app

Next.js App Router application for the photo-enhancement product. The current app includes a public landing page, an editor preview with local-only image selection, Supabase email/password account flows, a database migration, and Stripe credit-pack checkout/webhook routes.

## Local setup

Requirements: Node.js 20.9 or newer.

```bash
cd web
npm install
cp .env.example .env.local
npm run dev
```

Configure the values in `.env.local` before using account or billing features. Apply `supabase/migrations/0001_photo_projects.sql` to a Supabase project. In Supabase, configure the site URL and `/auth/callback` redirect. The migration uses row-level security for user-owned data; create the private `photo-projects` Storage bucket and storage policies before enabling uploads.

## External services

- **Supabase:** authentication and Postgres. `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be exposed to the browser.
- **Stripe:** create a one-time credit-pack price, set `STRIPE_CREDIT_PACK_PRICE_ID` and `STRIPE_CREDIT_PACK_CREDITS`, then configure `/api/billing/webhook` with `STRIPE_WEBHOOK_SECRET`. Checkout is server-created; paid credits are recorded from the signed webhook, not from the success redirect.
- **Cloud image processing:** not connected yet. `IMAGE_PROVIDER`, `IMAGE_PROVIDER_API_KEY`, and `IMAGE_PROVIDER_ENDPOINT` are placeholders for the server-side adapter. The editor does not upload the selected file or call an inference service yet.

Do not commit `.env.local`, API keys, uploaded photos, or generated images. No production deployment has been configured.
