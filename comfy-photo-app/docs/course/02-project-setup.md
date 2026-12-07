# Project setup

Set up the `comfy-photo-app` Node.js ESM project, link your shared `.env`, and configure `src/lib/config.js`.

By the end of this page your Node.js server has its environment linked to `/Users/hao/Desktop/.env` and passes its core health check.

---

### Link your shared `.env` & inspect `package.json`

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
ln -sf ../../.env .env
```

`package.json` uses `"type": "module"` (native ESM) on Node 22.13+ with `"dev"`, `"start"`, `"worker"`, and `"test"` scripts.

### Pause `src/server.js` to build `src/lib/config.js`

Before `server.js` starts listening, it imports `config` from `src/lib/config.js` to read `HOST`, `PORT`, `SESSION_SECRET`, `DATABASE_PATH`, `COMFYUI_URL`, upload byte limits, and the project root path.

---

## Check

Run the test suite to verify the project layout and imports:

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

You should see `✔ comfy-photo-app has all required Master Prompt public pages, assets, and src layers`.

---

**Previous:** [← Introduction](01-introduction.md) · **Next:** [Keys & local 3D face analyzer →](03-mac-vision-and-keys.md)
