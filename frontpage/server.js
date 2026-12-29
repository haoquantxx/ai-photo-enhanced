import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC = resolve(ROOT, "public");
const COPY = JSON.parse(await readFile(join(ROOT, "copy.json"), "utf8"));

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "0.0.0.0";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

const PAGE_ROUTES = {
  "/": "index.html",
  "/signin": "signin.html",
  "/signup": "signup.html",
  "/forgot-password": "forgot-password.html",
  "/reset-password": "reset-password.html",
  "/check-email": "check-email.html",
  "/verify-email": "verify-email.html",
  "/app": "app.html",
  "/waitlist/confirmed": "waitlist/confirmed.html",
  "/privacy": "privacy.html",
  "/terms": "terms.html",
  "/contact": "contact.html",
};

function runtimeConfig() {
  return {
    supabaseUrl: String(process.env.SUPABASE_URL || "").trim(),
    supabaseAnonKey: String(process.env.SUPABASE_ANON_KEY || "").trim(),
    appBaseUrl: String(process.env.APP_BASE_URL || "").trim(),
    product: COPY.productSlug,
    configured: Boolean(
      String(process.env.SUPABASE_URL || "").trim() &&
        String(process.env.SUPABASE_ANON_KEY || "").trim(),
    ),
  };
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(body);
}

function safePublicPath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const cleaned = normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, "");
  const full = resolve(PUBLIC, "." + cleaned);
  if (full !== PUBLIC && !full.startsWith(PUBLIC + sep)) return null;
  return full;
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function verifyAccessToken(token) {
  const config = runtimeConfig();
  if (!config.configured || !token) return null;
  const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
    headers: {
      apikey: config.supabaseAnonKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) return null;
  const body = await response.json();
  return body?.email ? { email: body.email } : null;
}

async function serveFile(res, filePath) {
  const data = await readFile(filePath);
  const type = MIME[extname(filePath)] || "application/octet-stream";
  send(res, 200, data, { "Content-Type": type, "Cache-Control": "public, max-age=300" });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const pathname = url.pathname;

    if (pathname === "/api/config" && req.method === "GET") {
      const config = runtimeConfig();
      send(
        res,
        200,
        JSON.stringify({
          supabaseUrl: config.supabaseUrl,
          supabaseAnonKey: config.supabaseAnonKey,
          appBaseUrl: config.appBaseUrl,
          product: config.product,
          configured: config.configured,
        }),
        { "Content-Type": "application/json; charset=utf-8" },
      );
      return;
    }

    if (pathname === "/api/copy" && req.method === "GET") {
      send(res, 200, JSON.stringify(COPY), {
        "Content-Type": "application/json; charset=utf-8",
      });
      return;
    }

    if (pathname === "/api/session" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = JSON.parse(raw || "{}");
      } catch {
        send(res, 400, JSON.stringify({ error: "invalid" }), {
          "Content-Type": "application/json; charset=utf-8",
        });
        return;
      }
      const user = await verifyAccessToken(payload.access_token);
      if (!user) {
        send(res, 401, JSON.stringify({ error: "unauthorized" }), {
          "Content-Type": "application/json; charset=utf-8",
        });
        return;
      }
      const secure = String(req.headers["x-forwarded-proto"] || "").includes("https")
        ? "; Secure"
        : "";
      send(res, 200, JSON.stringify({ email: user.email }), {
        "Content-Type": "application/json; charset=utf-8",
        "Set-Cookie": `pe_session=${encodeURIComponent(payload.access_token)}; HttpOnly; SameSite=Lax; Path=/${secure}`,
      });
      return;
    }

    if (pathname === "/api/session" && req.method === "DELETE") {
      send(res, 200, JSON.stringify({ ok: true }), {
        "Content-Type": "application/json; charset=utf-8",
        "Set-Cookie": "pe_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
      });
      return;
    }

    if (pathname === "/app" && (req.method === "GET" || req.method === "HEAD")) {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies.pe_session || "";
      const config = runtimeConfig();
      if (!token) {
        send(res, 302, "", { Location: "/signin?product=ai-photo-enhanced&intent=waitlist" });
        return;
      }
      if (config.configured) {
        const user = await verifyAccessToken(token);
        if (!user) {
          send(res, 302, "", {
            Location: "/signin?product=ai-photo-enhanced&intent=waitlist",
            "Set-Cookie": "pe_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
          });
          return;
        }
      }
      if (req.method === "HEAD") {
        send(res, 200, "", { "Content-Type": "text/html; charset=utf-8" });
        return;
      }
      send(res, 302, "", { Location: "/waitlist/confirmed?product=ai-photo-enhanced" });
      return;
    }

    if (pathname === "/waitlist/confirmed" && (req.method === "GET" || req.method === "HEAD")) {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies.pe_session || "";
      if (!token) {
        send(res, 302, "", { Location: "/signin?product=ai-photo-enhanced&intent=waitlist" });
        return;
      }
      if (req.method === "HEAD") {
        send(res, 200, "", { "Content-Type": "text/html; charset=utf-8" });
        return;
      }
      await serveFile(res, join(PUBLIC, "waitlist/confirmed.html"));
      return;
    }

    if (PAGE_ROUTES[pathname] && (req.method === "GET" || req.method === "HEAD")) {
      if (req.method === "HEAD") {
        send(res, 200, "", { "Content-Type": "text/html; charset=utf-8" });
        return;
      }
      await serveFile(res, join(PUBLIC, PAGE_ROUTES[pathname]));
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      const filePath = safePublicPath(pathname);
      if (!filePath) {
        send(res, 400, "Bad request", { "Content-Type": "text/plain; charset=utf-8" });
        return;
      }
      try {
        const info = await stat(filePath);
        if (info.isFile()) {
          if (req.method === "HEAD") {
            send(res, 200, "", { "Content-Type": MIME[extname(filePath)] || "application/octet-stream" });
            return;
          }
          await serveFile(res, filePath);
          return;
        }
      } catch {
        // fall through to 404
      }
    }

    send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
  } catch (error) {
    send(res, 500, "Server error", { "Content-Type": "text/plain; charset=utf-8" });
  }
});

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  server.listen(PORT, HOST, () => {
    console.log(`photo enhance front page on http://127.0.0.1:${PORT}`);
  });
}

export { server, runtimeConfig };
