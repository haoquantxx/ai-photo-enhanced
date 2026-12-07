# Evals & automated tests

Check every critical behavior of **Photo Enhanced** automatically with `npm test` before changing prompts, routes, or database rules.

By the end of this page one command runs all **6 tests** covering Master Prompt file structure, Supabase RLS, Stripe checkout, image type validation, /api/bugs, /api/chat, and Architecture Rule #2, catching regressions before code ever reaches production.

---

### Why evals come before deployment

Without automated checks, every edit is a guess. You fix one route and silently break RLS, CSRF, or Stripe billing without noticing. Running `npm test` before every deploy guarantees your guardrails stay green.

### What the suite checks

- **Database & RLS:** Verifies every user-owned table in `supabase/schema.sql` has both `ENABLE` and `FORCE ROW LEVEL SECURITY`.
- **Architecture Rule #2:** Verifies thin API routes delegate cleanly to `src/services/*`.
- **Core features:** Verifies Master Prompt file structure, Supabase RLS, Stripe checkout, image type validation, /api/bugs, /api/chat, and Architecture Rule #2.

---

## Check

Run the full test suite from your terminal:

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

Expected result: **6/6 tests passing** with `fail 0`.

---

**Previous:** [← Website, dashboard & tests](07-website-and-tests.md) · **Next:** [Server setup →](09-server-setup.md)
