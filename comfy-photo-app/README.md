# Photo Enhanced ComfyUI app

A small self-hosted photo studio with a public marketing site, local accounts and SQLite database, queued image jobs, and a separate worker that runs API-format workflows through ComfyUI.

The marketing page directly reuses the layout, stylesheet foundation, responsive sections, and mobile navigation pattern from [`../music-transfer-site`](../music-transfer-site/README.md), with its copy and artwork adapted for photo editing. That source is a static site only; it has no backend, account, database, or job code to carry over.

## Run locally

Requires Node.js 22.13 or newer. See [SETUP.md](SETUP.md) for ComfyUI and workflow configuration.

```bash
cd comfy-photo-app
cp .env.example .env
# Edit .env and set a private SESSION_SECRET.
npm run dev
```

In another terminal, from this folder, start the worker:

```bash
npm run worker
```

Open <http://127.0.0.1:3030>. The server and worker share a local SQLite database and upload directory. The sample workflow uses a conventional checkpoint-based img2img graph. Replace its checkpoint name with a model installed in ComfyUI and confirm the workflow works in ComfyUI before sending personal images.

## Project layout

```text
comfy-photo-app/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── SETUP.md
├── ARCHITECTURE.md
├── CHANGELOG.md
├── public/
│   ├── index.html
│   ├── dashboard.html
│   ├── auth.html
│   ├── privacy.html
│   ├── terms.html
│   ├── css/site.css
│   └── js/site.js
├── src/
│   ├── server.js
│   ├── worker.js
│   ├── api/routes.js
│   ├── services/
│   ├── integrations/comfyui.js
│   ├── db/migrations/001_initial.sql
│   ├── storage/
│   ├── jobs/
│   └── lib/
├── workflows/photo-edit-api.json
├── tests/
├── docs/api-routes.md
└── temp/
```

`temp/` and `.env` are local-only and ignored by Git. The older Next.js scaffold remains in [`../web`](../web/README.md) as an independent prototype.
