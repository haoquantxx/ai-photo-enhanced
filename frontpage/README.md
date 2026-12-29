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

Waitlist CTAs go to `/signup?product=ai-photo-enhanced&intent=waitlist`. After sign-up or sign-in, the page sends `POST /waitlist` to this server. The server calls `join_waitlist(p_product)` with the user's access token, then the site shows `/waitlist/confirmed`. The browser never calls the RPC. If the function is not deployed, the page shows **The waitlist isn't open yet.**

`/account` is signed-in only. **Delete my account** asks you to type DELETE, then `POST /account/delete` forwards to the shared back end. If that endpoint is missing, the page shows an honest error.

## Tests

```sh
cd frontpage
npm test
```
