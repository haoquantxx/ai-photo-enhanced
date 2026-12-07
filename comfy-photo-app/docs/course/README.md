# Photo Enhanced — Full-Stack Course Guide

Build **Photo Enhanced** from an empty folder: the native **FaceEnhanced Mac app** (10–15 good photos → local M3 Max 3D head-pose matching → Gemini Nano Banana 2.1 / OpenAI GPT Image 2 / ByteDance Seedream face fitting on photos & videos) paired with the **Marketing Site, Paid User Supabase DB, Stripe Checkout, and ComfyUI Cloud Studio**.

---

## Course Sidebar

### Getting started
1. [Introduction](01-introduction.md) — Hybrid Mac + Cloud face-fitting architecture
2. [Project setup](02-project-setup.md) — Folder layout, `.env`, `src/lib/config.js`, and first server startup

### Native Mac App (`FaceEnhanced.app`)
3. [Keys & local 3D face analyzer](03-mac-vision-and-keys.md) — `KeyStore.swift` (`chmod 600`) and `FaceProfileAnalyzer.swift` (Apple Vision + AVFoundation)
4. [Cloud face-fitting engines](04-mac-cloud-engines.md) — `CloudFaceClient.swift` (Gemini Nano Banana 2.1, OpenAI GPT Image 2, ByteDance Seedream), `FaceEnhancerModel.swift`, and `./build.sh`

### Database, Auth & Worker (`comfy-photo-app`)
5. [Database, Auth & Stripe billing](05-database-and-billing.md) — `supabase/schema.sql`, RLS, `supabase-store.js`, `auth.js`, and `billing.js`
6. [ComfyUI worker & AI support](06-worker-and-support.md) — `uploads.js`, `comfyui.js`, `comfy-edit.js`, `src/worker.js`, and `src/ai/index.js`

### Website & Verification
7. [Website, dashboard & tests](07-website-and-tests.md) — `music-migrate`-styled landing site, Mac app download, Studio dashboard, and `npm test`

### Evals & Deployment
8. [Evals & automated tests](08-evals.md) — Running `npm test` (6 checks) before every deploy
9. [Server setup](09-server-setup.md) — SSH keys, VPS firewall, non-root user, and Supabase network restrictions
10. [Deploy with Docker](10-deploy-with-docker.md) — One image, two Docker Compose services (`api` + `worker`)
