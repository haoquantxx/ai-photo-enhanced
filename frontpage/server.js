import { randomUUID, timingSafeEqual } from "node:crypto";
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
const WAITLIST_WINDOW_MS = 15 * 60 * 1000;
const WAITLIST_MAX = 5;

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
  "/privacy": "privacy.html",
  "/terms": "terms.html",
  "/contact": "contact.html",
};

const waitlistRateLimit = new Map();
const waitlistStateByUser = new Map();

function runtimeConfig() {
  const billing = String(process.env.BILLING_ENABLED || "0").trim();
  return {
    supabaseUrl: String(process.env.SUPABASE_URL || "").trim().replace(/\/$/, ""),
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

function parseJsonBody(raw) {
  if (!raw) return {};
  return JSON.parse(raw);
}

function sessionToken(req) {
  return parseCookies(req.headers.cookie).pe_session || "";
}

function csrfCookie(req) {
  return parseCookies(req.headers.cookie).pe_csrf || "";
}

function secureFlag(req) {
  return String(req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
}

function sessionCookie(req, token) {
  return `pe_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/${secureFlag(req)}`;
}

function clearSessionCookie() {
  return "pe_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0";
}

function csrfSetCookie(req, token) {
  return `pe_csrf=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/${secureFlag(req)}`;
}

function clearWaitlistCookie() {
  return "pe_waitlist=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0";
}

function issueCsrf(req) {
  const existing = csrfCookie(req);
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) {
    return { token: existing, cookie: null };
  }
  const token = randomUUID();
  return { token, cookie: csrfSetCookie(req, token) };
}

function tokensMatch(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  if (!a.length || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function allowedOrigins(req) {
  const config = runtimeConfig();
  const origins = new Set();
  if (config.appBaseUrl) {
    try {
      origins.add(new URL(config.appBaseUrl).origin);
    } catch {
      // Ignore a malformed APP_BASE_URL and fall back to the request host.
    }
  }
  const host = String(req.headers.host || "");
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim() || "http";
  if (host) origins.add(`${proto}://${host}`);
  const hostname = host.split(":")[0];
  if (hostname === "127.0.0.1" || hostname === "localhost") {
    const port = host.includes(":") ? `:${host.split(":")[1]}` : "";
    origins.add(`http://127.0.0.1${port}`);
    origins.add(`http://localhost${port}`);
  }
  return origins;
}

function requestOrigin(req) {
  const origin = String(req.headers.origin || "").trim();
  if (origin) return origin;
  const referer = String(req.headers.referer || "").trim();
  if (!referer) return "";
  try {
    return new URL(referer).origin;
  } catch {
    return "";
  }
}

function originAllowed(req) {
  const origin = requestOrigin(req);
  if (!origin) return false;
  try {
    return allowedOrigins(req).has(new URL(origin).origin);
  } catch {
    return false;
  }
}

function csrfAllowed(req, bodyCsrf) {
  const cookie = csrfCookie(req);
  const sent = String(req.headers["x-csrf-token"] || bodyCsrf || "");
  return Boolean(cookie && sent && tokensMatch(cookie, sent));
}

function rejectUnlessSafePost(req, res, bodyCsrf) {
  if (!originAllowed(req) || !csrfAllowed(req, bodyCsrf)) {
    sendJson(res, 403, { error: "forbidden" });
    return false;
  }
  return true;
}

function clientIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req.socket.remoteAddress || "unknown";
}

function checkRateLimit(key) {
  const now = Date.now();
  const records = (waitlistRateLimit.get(key) || []).filter((ts) => now - ts < WAITLIST_WINDOW_MS);
  if (records.length >= WAITLIST_MAX) {
    waitlistRateLimit.set(key, records);
    return false;
  }
  records.push(now);
  waitlistRateLimit.set(key, records);
  return true;
}

function injectCsrf(html, token) {
  const meta = `<meta name="csrf-token" content="${token}">`;
  if (html.includes("</head>")) return html.replace("</head>", `  ${meta}\n</head>`);
  return `${meta}\n${html}`;
}

async function supabaseFetch(path, init = {}) {
  const config = runtimeConfig();
  if (!config.configured) {
    const error = new Error("SIGN_IN_NOT_OPEN");
    error.code = "SIGN_IN_NOT_OPEN";
    throw error;
  }
  const headers = {
    apikey: config.supabaseAnonKey,
    "Content-Type": "application/json",
    ...(init.headers || {}),
  };
  const response = await fetch(`${config.supabaseUrl}${path}`, { ...init, headers });
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { message: text };
    }
  }
  return { response, body };
}

async function verifyAccessToken(token) {
  const config = runtimeConfig();
  if (!config.configured || !token) return null;
  const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: config.supabaseAnonKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) return null;
  const body = await response.json();
  return body?.email ? { email: body.email, id: body.id || body.email } : null;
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

async function joinWaitlistAsUser(token, userId) {
  const config = runtimeConfig();
  if (!config.configured) {
    const error = new Error("WAITLIST_NOT_OPEN");
    error.code = "WAITLIST_NOT_OPEN";
    throw error;
  }
  const response = await fetch(`${config.supabaseUrl}/rest/v1/rpc/join_waitlist`, {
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
  let already = false;
  const text = await response.text();
  if (text) {
    try {
      const payload = JSON.parse(text);
      if (payload?.status === "already_on_list" || payload?.already === true) already = true;
    } catch {
      // The shared function may return an empty body.
    }
  }
  const result = { ok: true, already, onList: true };
  if (userId) waitlistStateByUser.set(userId, result);
  return result;
}

async function serveHtml(req, res, filePath, status = 200) {
  const csrf = issueCsrf(req);
  const html = injectCsrf(await readFile(filePath, "utf8"), csrf.token);
  const headers = { "Content-Type": "text/html; charset=utf-8" };
  if (csrf.cookie) headers["Set-Cookie"] = csrf.cookie;
  if (req.method === "HEAD") {
    send(res, status, "", headers);
    return;
  }
  send(res, status, html, headers);
}

async function serveFile(res, filePath) {
  const data = await readFile(filePath);
  const type = MIME[extname(filePath)] || "application/octet-stream";
  send(res, 200, data, { "Content-Type": type, "Cache-Control": "public, max-age=300" });
}

function redirect(res, location, cookies = []) {
  const headers = { Location: location };
  if (cookies.length === 1) headers["Set-Cookie"] = cookies[0];
  else if (cookies.length > 1) headers["Set-Cookie"] = cookies;
  send(res, 302, "", headers);
}

async function currentUser(req) {
  const token = sessionToken(req);
  if (!token) return null;
  const config = runtimeConfig();
  if (!config.configured) return { email: "signed-in", id: "local", token };
  const user = await verifyAccessToken(token);
  return user ? { ...user, token } : null;
}

async function serveSignedInPage(req, res, filePath) {
  const user = await currentUser(req);
  if (!user) {
    redirect(res, "/signin?product=ai-photo-enhanced&intent=waitlist", sessionToken(req) ? [clearSessionCookie()] : []);
    return;
  }
  await serveHtml(req, res, filePath);
}

function billingPath(pathname) {
  return (
    pathname.startsWith("/api/billing") ||
    pathname.startsWith("/billing") ||
    pathname === "/upgrade" ||
    pathname === "/pricing"
  );
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const pathname = url.pathname;
    const config = runtimeConfig();

    if (!config.billingEnabled && billingPath(pathname)) {
      send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }

    if (pathname === "/api/config" && req.method === "GET") {
      sendJson(res, 200, {
        product: config.product,
        configured: config.configured,
        billingEnabled: config.billingEnabled,
        appBaseUrl: config.appBaseUrl,
      });
      return;
    }

    if (pathname === "/api/copy" && req.method === "GET") {
      sendJson(res, 200, COPY);
      return;
    }

    if (pathname === "/api/csrf" && req.method === "GET") {
      const csrf = issueCsrf(req);
      const headers = {};
      if (csrf.cookie) headers["Set-Cookie"] = csrf.cookie;
      sendJson(res, 200, { csrfToken: csrf.token }, headers);
      return;
    }

    if (pathname === "/api/session" && req.method === "GET") {
      const user = await currentUser(req);
      if (!user) {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      sendJson(res, 200, { email: user.email, id: user.id });
      return;
    }

    if (pathname === "/api/session" && req.method === "DELETE") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = parseJsonBody(raw);
      } catch {
        payload = {};
      }
      if (!rejectUnlessSafePost(req, res, payload.csrf)) return;
      const token = sessionToken(req);
      if (config.configured && token) {
        try {
          await supabaseFetch("/auth/v1/logout", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch {
          // Local sign-out still proceeds.
        }
      }
      sendJson(res, 200, { ok: true }, {
        "Set-Cookie": [clearSessionCookie(), clearWaitlistCookie()],
      });
      return;
    }

    if (pathname === "/signup" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = parseJsonBody(raw);
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (!rejectUnlessSafePost(req, res, payload.csrf)) return;
      if (payload.ageConfirmed !== true) {
        sendJson(res, 400, { error: "AGE_REQUIRED" });
        return;
      }
      const email = String(payload.email || "").trim();
      const password = String(payload.password || "");
      if (!email || !password) {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (!config.configured) {
        sendJson(res, 503, { error: "SIGN_IN_NOT_OPEN" });
        return;
      }
      try {
        const intent = String(payload.intent || "");
        const confirmPath = intent === "waitlist" ? "/auth/confirm?intent=waitlist" : "/auth/confirm";
        const redirectTo = `${config.appBaseUrl || `http://${req.headers.host}`}${confirmPath}`;
        const { response, body } = await supabaseFetch(
          `/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`,
          {
            method: "POST",
            body: JSON.stringify({ email, password }),
          },
        );
        if (response.status === 429) {
          sendJson(res, 429, { error: "RATE_LIMITED" });
          return;
        }
        if (!response.ok) {
          const message = String(body?.msg || body?.error_description || body?.message || "");
          if (/already|registered|exists/i.test(message) || response.status === 422) {
            sendJson(res, 409, { error: "ACCOUNT_EXISTS" });
            return;
          }
          if (/password/i.test(message)) {
            sendJson(res, 400, { error: "WEAK_PASSWORD" });
            return;
          }
          sendJson(res, 400, { error: "SIGNUP_FAILED" });
          return;
        }
        const access = body?.access_token || "";
        const userId = body?.user?.id || "";
        let waitlist = null;
        const cookies = [];
        if (access) {
          cookies.push(sessionCookie(req, access));
          if (intent === "waitlist") {
            try {
              waitlist = await joinWaitlistAsUser(access, userId || body?.user?.email);
            } catch {
              waitlist = { ok: false, error: "WAITLIST_NOT_OPEN" };
            }
          }
        }
        sendJson(
          res,
          200,
          {
            ok: true,
            email: body?.user?.email || email,
            needsVerification: !access,
            session: Boolean(access),
            waitlist,
          },
          cookies.length ? { "Set-Cookie": cookies.length === 1 ? cookies[0] : cookies } : {},
        );
      } catch (error) {
        sendJson(res, error.code === "SIGN_IN_NOT_OPEN" ? 503 : 400, {
          error: error.code || "SIGNUP_FAILED",
        });
      }
      return;
    }

    if (pathname === "/signin" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = parseJsonBody(raw);
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (!rejectUnlessSafePost(req, res, payload.csrf)) return;
      if (!config.configured) {
        sendJson(res, 503, { error: "SIGN_IN_NOT_OPEN" });
        return;
      }
      try {
        const { response, body } = await supabaseFetch("/auth/v1/token?grant_type=password", {
          method: "POST",
          body: JSON.stringify({
            email: String(payload.email || "").trim(),
            password: String(payload.password || ""),
          }),
        });
        if (response.status === 429) {
          sendJson(res, 429, { error: "RATE_LIMITED" });
          return;
        }
        if (!response.ok || !body?.access_token) {
          sendJson(res, 401, { error: "INVALID_CREDENTIALS" });
          return;
        }
        sendJson(
          res,
          200,
          { ok: true, email: body?.user?.email || payload.email },
          { "Set-Cookie": sessionCookie(req, body.access_token) },
        );
      } catch (error) {
        sendJson(res, error.code === "SIGN_IN_NOT_OPEN" ? 503 : 401, {
          error: error.code || "INVALID_CREDENTIALS",
        });
      }
      return;
    }

    if (pathname === "/forgot-password" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = parseJsonBody(raw);
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (!rejectUnlessSafePost(req, res, payload.csrf)) return;
      if (!config.configured) {
        sendJson(res, 503, { error: "SIGN_IN_NOT_OPEN" });
        return;
      }
      try {
        const redirectTo = `${config.appBaseUrl || `http://${req.headers.host}`}/auth/confirm`;
        const { response } = await supabaseFetch("/auth/v1/recover", {
          method: "POST",
          body: JSON.stringify({
            email: String(payload.email || "").trim(),
            redirect_to: redirectTo,
          }),
        });
        if (response.status === 429) {
          sendJson(res, 429, { error: "RATE_LIMITED" });
          return;
        }
        sendJson(res, 200, { ok: true });
      } catch (error) {
        sendJson(res, error.code === "SIGN_IN_NOT_OPEN" ? 503 : 200, { ok: true });
      }
      return;
    }

    if (pathname === "/reset-password" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = parseJsonBody(raw);
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (!rejectUnlessSafePost(req, res, payload.csrf)) return;
      const auth = await requireUser(req, res);
      if (!auth) return;
      const password = String(payload.password || "");
      if (password.length < 10) {
        sendJson(res, 400, { error: "WEAK_PASSWORD" });
        return;
      }
      try {
        const { response } = await supabaseFetch("/auth/v1/user", {
          method: "PUT",
          headers: { Authorization: `Bearer ${auth.token}` },
          body: JSON.stringify({ password }),
        });
        if (!response.ok) {
          sendJson(res, 400, { error: "TOKEN_INVALID" });
          return;
        }
        sendJson(res, 200, { ok: true });
      } catch {
        sendJson(res, 400, { error: "TOKEN_INVALID" });
      }
      return;
    }

    if (pathname === "/auth/confirm" && (req.method === "GET" || req.method === "HEAD")) {
      const tokenHash = String(url.searchParams.get("token_hash") || "");
      const type = String(url.searchParams.get("type") || "");
      const allowedTypes = new Set(["signup", "recovery", "email_change", "email"]);
      if (!tokenHash || !allowedTypes.has(type) || !config.configured) {
        await serveHtml(req, res, join(PUBLIC, "auth-confirm.html"), 400);
        return;
      }
      try {
        const { response, body } = await supabaseFetch("/auth/v1/verify", {
          method: "POST",
          body: JSON.stringify({ token_hash: tokenHash, type: type === "email" ? "signup" : type }),
        });
        if (!response.ok || !body?.access_token) {
          await serveHtml(req, res, join(PUBLIC, "auth-confirm.html"), 400);
          return;
        }
        const cookies = [sessionCookie(req, body.access_token)];
        if (type === "recovery") {
          redirect(res, "/reset-password", cookies);
          return;
        }
        const intent = String(url.searchParams.get("intent") || "");
        if (intent === "waitlist") {
          const userId = body?.user?.id || body?.user?.email || "";
          try {
            await joinWaitlistAsUser(body.access_token, userId);
          } catch {
            // Confirmed page will show the honest waitlist-not-open state.
          }
          redirect(res, "/waitlist/confirmed", cookies);
          return;
        }
        redirect(res, "/account", cookies);
      } catch {
        await serveHtml(req, res, join(PUBLIC, "auth-confirm.html"), 400);
      }
      return;
    }

    if (pathname === "/api/waitlist-status" && req.method === "GET") {
      const auth = await requireUser(req, res);
      if (!auth) return;
      const stored = waitlistStateByUser.get(auth.user.id);
      if (stored) {
        sendJson(res, 200, stored);
        return;
      }
      sendJson(res, 200, { ok: true, already: false, onList: false });
      return;
    }

    if (pathname === "/waitlist" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = parseJsonBody(raw);
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (!rejectUnlessSafePost(req, res, payload.csrf)) return;
      const auth = await requireUser(req, res);
      if (!auth) return;
      const ipOk = checkRateLimit(`ip:${clientIp(req)}`);
      const userOk = checkRateLimit(`user:${auth.user.id}`);
      if (!ipOk || !userOk) {
        sendJson(res, 429, { error: "RATE_LIMITED", message: "Too many waitlist attempts. Try again later." });
        return;
      }
      try {
        const result = await joinWaitlistAsUser(auth.token, auth.user.id);
        sendJson(res, 200, result);
      } catch {
        sendJson(res, 503, { error: "WAITLIST_NOT_OPEN" });
      }
      return;
    }

    if (pathname === "/account/delete" && req.method === "POST") {
      const raw = await readBody(req);
      let payload = {};
      try {
        payload = parseJsonBody(raw);
      } catch {
        sendJson(res, 400, { error: "invalid" });
        return;
      }
      if (!rejectUnlessSafePost(req, res, payload.csrf)) return;
      const auth = await requireUser(req, res);
      if (!auth) return;
      if (String(payload.confirm || "").trim() !== "DELETE") {
        sendJson(res, 400, { error: "confirm_required" });
        return;
      }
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
        waitlistStateByUser.delete(auth.user.id);
        sendJson(res, 200, { ok: true }, {
          "Set-Cookie": [clearSessionCookie(), clearWaitlistCookie()],
        });
      } catch {
        sendJson(res, 503, { error: "ACCOUNT_DELETE_UNAVAILABLE" });
      }
      return;
    }

    if ((pathname === "/app" || pathname.startsWith("/app/")) && (req.method === "GET" || req.method === "HEAD")) {
      const user = await currentUser(req);
      redirect(res, user ? "/waitlist/confirmed" : "/");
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

    if (pathname === "/verify-email" && (req.method === "GET" || req.method === "HEAD")) {
      redirect(res, "/auth/confirm");
      return;
    }

    if (PAGE_ROUTES[pathname] && (req.method === "GET" || req.method === "HEAD")) {
      await serveHtml(req, res, join(PUBLIC, PAGE_ROUTES[pathname]));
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
          if (extname(filePath) === ".html") {
            await serveHtml(req, res, filePath);
            return;
          }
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

export { server, runtimeConfig, joinWaitlistAsUser, waitlistStateByUser, waitlistRateLimit };
