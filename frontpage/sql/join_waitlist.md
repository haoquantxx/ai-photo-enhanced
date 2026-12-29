# Shared waitlist write path

This site does **not** create a waitlist table.

The browser never calls the Supabase RPC. After sign-in, the page sends `POST /waitlist` to this site's Node server with the signed-in session cookie. The server calls:

```
POST {SUPABASE_URL}/rest/v1/rpc/join_waitlist
Authorization: Bearer <signed-in user access token>
apikey: <SUPABASE_ANON_KEY>
Content-Type: application/json

{ "p_product": "ai-photo-enhanced" }
```

There is no email field. The account session is the identity.

Do not apply SQL from this folder.
