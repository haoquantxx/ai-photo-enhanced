# photo enhance — public waitlist front page

This folder is the public front page for **photo enhance**. It is separate from the Swift Mac app and from the older Next.js prototype in `web/`.

## Run locally

```sh
cd frontpage
cp .env.example .env   # leave values empty to preview the "sign-in isn't open yet" state
node server.js
```

Open `http://127.0.0.1:4173`.

Config comes only from the environment:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `APP_BASE_URL`

If those values are missing, every page still loads. Sign-in and sign-up show **Sign-in isn't open yet.**

## Waitlist

Waitlist CTAs go to `/signup?product=ai-photo-enhanced&intent=waitlist`. After sign-up or sign-in, the site calls the shared Supabase RPC `join_waitlist` and then shows `/waitlist/confirmed?product=ai-photo-enhanced` with new and already-on-list states. There is no `POST /api/waitlist`. If the function is not deployed, the page shows **The waitlist isn't open yet.**

## Tests

```sh
cd frontpage
npm test
```
