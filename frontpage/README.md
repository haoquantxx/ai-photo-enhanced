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
- `ACCOUNT_DELETE_URL`
- `BILLING_ENABLED` (default `0`; billing UI stays hidden)

If those values are missing, every page still loads. Sign-in and sign-up show **Sign-in isn't open yet.**

## Waitlist

Waitlist CTAs go to `/signup?product=ai-photo-enhanced&intent=waitlist`. Sign-up, sign-in, and waitlist writes go through this server. The browser never posts to Supabase Auth or the waitlist RPC. After a waitlist sign-up, the server calls `join_waitlist(p_product)` with the user's access token. After a waitlist sign-in, the page shows a **Join the waitlist** button. `/waitlist/confirmed` reads the server's state for that user.

State-changing POST routes require a matching Origin and a per-session CSRF token. `/account` is signed-in only. **Delete my account** asks you to type DELETE, then `POST /account/delete` forwards to the shared back end. If that endpoint is missing, the page shows an honest error. Email confirm and password reset land on `/auth/confirm`.

## Tests

```sh
cd frontpage
npm test
```
