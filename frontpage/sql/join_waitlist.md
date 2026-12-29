# Shared waitlist write path

This site does **not** create a waitlist table.

Waitlist rows are written only through the shared function from haoquantxx/music-migrate PR #16:

```sql
public.join_waitlist(p_email text, p_product text, p_consent boolean)
```

Call it as:

```
POST {SUPABASE_URL}/rest/v1/rpc/join_waitlist
Authorization: Bearer <signed-in user access token>
apikey: <SUPABASE_ANON_KEY>
Content-Type: application/json

{ "p_email": "<email>", "p_product": "ai-photo-enhanced", "p_consent": true }
```

Do not apply SQL from this folder. The function lives with the shared auth work and is not run from this repository.
