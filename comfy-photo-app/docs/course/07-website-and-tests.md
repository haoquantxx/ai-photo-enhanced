# Website, dashboard & tests

Serve the `music-migrate`-styled marketing website, Mac app download (`FaceEnhanced-macOS.zip`), auth flow, and studio dashboard, then run the full test suite.

By the end of this page all 6 automated tests pass and Photo Enhanced looks and feels identical to the rest of your portfolio.

---

### Pages & Design Tokens (`public/`)

- `public/css/landing.css`, `auth.css`, `app.css` — Cloned directly from `music-migrate`'s light/dark design tokens (`--canvas`, `--ink`, `--accent`) so every app in your portfolio feels built by one author.
- `public/index.html` + `js/landing.js` — Marketing hero, 3-step pipeline, Free Mac App (`FaceEnhanced-macOS.zip`) vs. Pro Studio pricing, FAQ, and footer.
- `public/auth.html` + `js/auth-ui.js` — Sign in / Sign up toggle + header account menu.
- `public/dashboard.html` + `js/dashboard.js` — Photo dropzone & ComfyUI job queue (`POST /api/jobs`), live Plan badge (`GET /api/billing/status`), **Upgrade Pro** button (`POST /api/billing/checkout`), **Report Bug** modal (`POST /api/bugs`), and **Floating Support Chat** (`POST /api/chat`).

---

## Check

Run all automated tests:

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

Expected result: **6/6 tests passing**.

Start both processes locally and open `http://127.0.0.1:3000`:

```bash
npm run dev      # Terminal 1: Web marketing site & API
npm run worker   # Terminal 2: ComfyUI background worker
```

---

**Previous:** [← ComfyUI worker & AI support](06-worker-and-support.md) · **Back to:** [Course Index](README.md)
