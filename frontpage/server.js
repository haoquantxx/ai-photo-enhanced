import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC = resolve(ROOT, "public");
const COPY = JSON.parse(await readFile(join(ROOT, "copy.json"), "utf8"));

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "0.0.0.0";
const PRODUCT = COPY.productSlug;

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
  "/privacy": "privacy.html",
  "/terms": "terms.html",
  "/contact": "contact.html",
};

function runtimeConfig() {
  const billing = String(process.env.BILLING_ENABLED || "0").trim();
  return {
    supabaseUrl: String(process.env.SUPABASE_URL || "").trim(),
    supabaseAnonKey: String(process.env.SUPABASE_ANON_KEY || "").trim(),
    appBaseUrl: String(process.env.APP_BASE_URL || "").trim(),
    accountDeleteUrl: String(process.env.ACCOUNT_DELETE_URL || "").trim(),
    product: PRODUCT,
    billingEnabled: billing === "1" || billing.toLowerCase() === "true",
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

function sendJson(res, status, payload, headers = {}) {
  send(res, status, JSON.stringify(payload), {
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
  });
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

function sessionToken(req) {
  return parseCookies(req.headers.cookie).pe_session || "";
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
  return body?.email ? { email: body.email, id: body.id || "" } : null;
}

async function requireUser(req, res) {
  const token = sessionToken(req);
  if (!token) {
    sendJson(res, 401, { error: "unauthorized" });
    return null;
  }
  const user = await verifyAccessToken(token);
  if (!user) {
    sendJson(res, 401, { error: "unauthorized" });
    return null;
  }
  return { token, user };
}

async function joinWaitlistAsUser(token) {
  const config = runtimeConfig();
  if (!config.configured) {
    const error = new Error("WAITLIST_NOT_OPEN");
    error.code = "WAITLIST_NOT_OPEN";
    throw error;
  }
  const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/join_waitlist`, {
    method: "POST",
    headers: {
      apikey: config.supabaseAnonKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_product: PRODUCT }),
  });
  if (!response.ok) {
    const error = new Error("WAITLIST_NOT_OPEN");
    error.code = "WAITLIST_NOT_OPEN";
    throw error;
  }
  let status = "added";
  const text = await response.text();
  if (text) {
    try {
      const payload = JSON.parse(text);
      if (payload?.status === "already_on_list" || payload?.status === "added") {
        status = payload.status;
      }
    } catch {
      // The shared function may return an empty body.
    }
  }
  return { ok: true, status };
}

async function serveFile(res, filePath) {
  const data = await readFile(filePath);
  const type = MIME[extname(filePath)] || "application/octet-stream";
  send(res, 200, data, { "Content-Type": type, "Cache-Control": "public, max-age=300" });
}

function redirectSignedOut(res) {
  send(res, 302, "", { Location: "/signin?product=ai-photo-enhanced&intent=waitlist" });
}

async function serveSignedInPage(req, res, filePath) {
  const token = sessionToken(req);
  if (!token) {
    redirectSignedOut(res);
    return;
  }
  const config = runtimeConfig();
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
  await serveFile(res, filePath);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const pathname = url.pathname;

    if (pathname === "/api/config" && req.method === "GET") {
      const config = runtimeConfig();
      sendJson(res, 200, {
        supabaseUrl: config.supabaseUrl,
        supabaseAnonKey: config.supabaseAnonKey,
        appBaseUrl: config.appBaseUrl,
        product: config.product,
        configured: config.configured,
        billingEnabled: config.billingEnabled,
      });
      return;
    }

    if (pathname === "/api/copy" && req.method === "GET") {
      sendJson(res, 200, COPY);
      return;
    }

    if (pathname === "/api/session" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = JSON.parse(raw || "{}");
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      const user = await verifyAccessToken(payload.access_token);
      if (!user) {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      const secure = String(req.headers["x-forwarded-proto"] || "").includes("https")
        ? "; Secure"
        : "";
      sendJson(res, 200, { email: user.email }, {
        "Set-Cookie": `pe_session=${encodeURIComponent(payload.access_token)}; HttpOnly; SameSite=Lax; Path=/${secure}`,
      });
      return;
    }

    if (pathname === "/api/session" && req.method === "DELETE") {
      sendJson(res, 200, { ok: true }, {
        "Set-Cookie": "pe_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
      });
      return;
    }

    if (pathname === "/waitlist" && req.method === "POST") {
      const auth = await requireUser(req, res);
      if (!auth) return;
      try {
        const result = await joinWaitlistAsUser(auth.token);
        sendJson(res, 200, result);
      } catch {
        sendJson(res, 503, { error: "WAITLIST_NOT_OPEN" });
      }
      return;
    }

    if (pathname === "/account/delete" && req.method === "POST") {
      const auth = await requireUser(req, res);
      if (!auth) return;
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = JSON.parse(raw || "{}");
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (String(payload.confirm || "") !== "DELETE") {
        sendJson(res, 400, { error: "confirm_required" });
        return;
      }
      const config = runtimeConfig();
      if (!config.accountDeleteUrl) {
        sendJson(res, 503, { error: "ACCOUNT_DELETE_UNAVAILABLE" });
        return;
      }
      try {
        const upstream = await fetch(config.accountDeleteUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${auth.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ confirm: "DELETE" }),
        });
        if (!upstream.ok) {
          sendJson(res, 503, { error: "ACCOUNT_DELETE_UNAVAILABLE" });
          return;
        }
        sendJson(res, 200, { ok: true }, {
          "Set-Cookie": "pe_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
        });
      } catch {
        sendJson(res, 503, { error: "ACCOUNT_DELETE_UNAVAILABLE" });
      }
      return;
    }

    if (pathname === "/app" && (req.method === "GET" || req.method === "HEAD")) {
      const token = sessionToken(req);
      if (!token) {
        redirectSignedOut(res);
        return;
      }
      send(res, 302, "", { Location: "/waitlist/confirmed?product=ai-photo-enhanced" });
      return;
    }

    if (pathname === "/waitlist/confirmed" && (req.method === "GET" || req.method === "HEAD")) {
      await serveSignedInPage(req, res, join(PUBLIC, "waitlist/confirmed.html"));
      return;
    }

    if (pathname === "/account" && (req.method === "GET" || req.method === "HEAD")) {
      await serveSignedInPage(req, res, join(PUBLIC, "account.html"));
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
  } catch {
    send(res, 500, "Server error", { "Content-Type": "text/plain; charset=utf-8" });
  }
});

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  server.listen(PORT, HOST, () => {
    console.log(`photo enhance front page on http://127.0.0.1:${PORT}`);
  });
}

export { server, runtimeConfig, joinWaitlistAsUser };
