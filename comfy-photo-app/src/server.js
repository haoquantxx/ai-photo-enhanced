import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { config } from "./lib/config.js";
import { route } from "./api/routes.js";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".zip": "application/zip",
};

const pageMap = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/app", "dashboard.html"],
  ["/dashboard", "dashboard.html"],
  ["/dashboard.html", "dashboard.html"],
  ["/auth", "auth.html"],
  ["/auth.html", "auth.html"],
  ["/privacy", "privacy.html"],
  ["/privacy.html", "privacy.html"],
  ["/terms", "terms.html"],
  ["/terms.html", "terms.html"],
]);

const assets = new Set([
  "/css/landing.css",
  "/css/app.css",
  "/css/auth.css",
  "/css/site.css",
  "/css/app-pages.css",
  "/js/landing.js",
  "/js/dashboard.js",
  "/js/auth-ui.js",
  "/js/site.js",
  "/downloads/FaceEnhanced-macOS.zip",
]);

if (!["127.0.0.1", "::1", "localhost"].includes(config.host) && (config.secret.length < 32 || config.secret.includes("change-before-deploy"))) {
  throw new Error("Set SESSION_SECRET to a unique value of at least 32 characters before listening beyond localhost.");
}

export const app = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname === "/signin" || url.pathname === "/signup") {
      res.writeHead(302, { location: `/auth.html?mode=${url.pathname.slice(1)}`, "cache-control": "no-store" });
      res.end();
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const limit = req.method === "POST" && url.pathname === "/api/jobs" ? config.maxUpload + 1_000_000 : 1_000_000;
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) {
          res.writeHead(413, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Request is too large." }));
          return;
        }
        chunks.push(chunk);
      }
      const headers = new Headers(req.headers);
      const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks);
      const request = new Request(url, { method: req.method, headers, body, ...(body ? { duplex: "half" } : {}) });
      const result = await route(request);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.body) Readable.fromWeb(result.body).pipe(res);
      else res.end();
      return;
    }
    if (!pageMap.has(url.pathname) && !assets.has(url.pathname)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const target = pageMap.has(url.pathname)
      ? path.join(config.root, "public", pageMap.get(url.pathname))
      : path.join(config.root, "public", url.pathname);
    const data = await fs.readFile(target);
    res.writeHead(200, {
      "content-type": types[path.extname(target)] || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "cache-control": "no-cache",
    });
    res.end(data);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end("The request could not be completed.");
  }
});

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"))) {
  app.listen(config.port, config.host, () => console.log(`Photo Studio listening at http://${config.host}:${config.port}`));
}
