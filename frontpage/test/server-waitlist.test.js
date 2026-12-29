import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { describe, it, before, after } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP_PORT = 4181;
const AUTH_PORT = 4182;
const DELETE_PORT = 4183;
const BASE = `http://127.0.0.1:${APP_PORT}`;

let app;
let auth;
let deleter;
const rpcCalls = [];
const signupCalls = [];
const verifyCalls = [];
const deleteCalls = [];
const usersByToken = {
  "user-token": { email: "pat@example.com", id: "user-1" },
  "user-token-2": { email: "sam@example.com", id: "user-2" },
  "user-token-3": { email: "lee@example.com", id: "user-3" },
  "user-token-4": { email: "rio@example.com", id: "user-4" },
};
const signupUrls = [];

function listen(server, port) {
  return new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
}

function cookieHeader(response) {
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie")].filter(Boolean);
  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

function mergeCookies(...parts) {
  const jar = new Map();
  for (const part of parts) {
    for (const cookie of String(part || "").split(";")) {
      const trimmed = cookie.trim();
      if (!trimmed) continue;
      const idx = trimmed.indexOf("=");
      if (idx === -1) continue;
      jar.set(trimmed.slice(0, idx), trimmed);
    }
  }
  return [...jar.values()].join("; ");
}

async function csrfPair() {
  const page = await fetch(`${BASE}/signup`);
  const html = await page.text();
  const token = html.match(/name="csrf-token" content="([^"]+)"/)?.[1];
  return { token, cookie: cookieHeader(page) };
}

async function signIn(emailToken, csrf) {
  const response = await fetch(`${BASE}/signin`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      "x-csrf-token": csrf.token,
      cookie: csrf.cookie,
    },
    body: JSON.stringify({
      email: emailToken === "user-token-2" ? "sam@example.com" : "pat@example.com",
      password: "password12",
    }),
  });
  assert.equal(response.status, 200);
  return mergeCookies(csrf.cookie, cookieHeader(response));
}

before(async () => {
  auth = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
    if (req.url === "/auth/v1/user" && req.method === "GET") {
      const user = usersByToken[token];
      if (!user) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(user));
      return;
    }
    if (req.url?.startsWith("/auth/v1/token")) {
      const payload = JSON.parse(body || "{}");
      const access = payload.email === "sam@example.com" ? "user-token-2" : "user-token";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        access_token: access,
        user: usersByToken[access],
      }));
      return;
    }
    if (req.url?.startsWith("/auth/v1/signup")) {
      signupUrls.push(req.url);
      signupCalls.push(JSON.parse(body || "{}"));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        access_token: "user-token",
        user: usersByToken["user-token"],
      }));
      return;
    }
    if (req.url === "/auth/v1/verify") {
      const payload = JSON.parse(body || "{}");
      verifyCalls.push(payload);
      if (payload.token_hash === "good-hash" || payload.token_hash === "plain-hash" || payload.token_hash === "waitlist-hash") {
        const access = payload.token_hash === "plain-hash"
          ? "user-token-3"
          : payload.token_hash === "waitlist-hash"
            ? "user-token-4"
            : "user-token";
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          access_token: access,
          user: usersByToken[access],
        }));
        return;
      }
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "invalid" }));
      return;
    }
    if (req.url === "/rest/v1/rpc/join_waitlist") {
      rpcCalls.push({
        auth: req.headers.authorization,
        body: JSON.parse(body || "{}"),
      });
      const already = rpcCalls.filter((call) => call.auth === req.headers.authorization).length > 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: already ? "already_on_list" : "added" }));
      return;
    }
    if (req.url === "/auth/v1/logout") {
      res.writeHead(204);
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await listen(auth, AUTH_PORT);

  deleter = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    deleteCalls.push({
      auth: req.headers.authorization,
      body: Buffer.concat(chunks).toString("utf8"),
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });
  await listen(deleter, DELETE_PORT);

  app = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(APP_PORT),
      HOST: "127.0.0.1",
      APP_BASE_URL: BASE,
      SUPABASE_URL: `http://127.0.0.1:${AUTH_PORT}`,
      SUPABASE_ANON_KEY: "anon",
      ACCOUNT_DELETE_URL: `http://127.0.0.1:${DELETE_PORT}/delete`,
      BILLING_ENABLED: "0",
    },
    stdio: "ignore",
  });

  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch(`${BASE}/`);
      if (response.ok) return;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("server did not start");
});

after(() => {
  app?.kill("SIGTERM");
  auth?.close();
  deleter?.close();
});

describe("server waitlist", () => {
  it("calls join_waitlist(p_product) as the signed-in user", async () => {
    const csrf = await csrfPair();
    const cookie = await signIn("user-token", csrf);
    const first = await fetch(`${BASE}/waitlist`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        "x-csrf-token": csrf.token,
        cookie,
      },
      body: JSON.stringify({ email: "should-not-be-used@example.com" }),
    });
    assert.equal(first.status, 200);
    const firstBody = await first.json();
    assert.equal(firstBody.ok, true);
    assert.equal(firstBody.already, false);
    assert.equal(rpcCalls[0].auth, "Bearer user-token");
    assert.deepEqual(rpcCalls[0].body, { p_product: "ai-photo-enhanced" });
    assert.equal(rpcCalls[0].body.p_email, undefined);

    const second = await fetch(`${BASE}/waitlist`, {
      method: "POST",
      headers: {
        Origin: BASE,
        "x-csrf-token": csrf.token,
        cookie,
      },
    });
    const secondBody = await second.json();
    assert.equal(secondBody.ok, true);
    assert.equal(secondBody.already, true);
  });

  it("does not carry already-on-list state from one account to another", async () => {
    const csrf = await csrfPair();
    const firstCookie = await signIn("user-token", csrf);
    await fetch(`${BASE}/waitlist`, {
      method: "POST",
      headers: { Origin: BASE, "x-csrf-token": csrf.token, cookie: firstCookie },
    });
    const secondCookie = await signIn("user-token-2", csrf);
    const status = await fetch(`${BASE}/api/waitlist-status`, { headers: { cookie: secondCookie } });
    const body = await status.json();
    assert.equal(body.onList, false);
    assert.equal(body.already, false);
  });

  it("rate-limits waitlist joins", async () => {
    const csrf = await csrfPair();
    const cookie = await signIn("user-token-2", csrf);
    let lastStatus = 0;
    for (let i = 0; i < 6; i += 1) {
      const response = await fetch(`${BASE}/waitlist`, {
        method: "POST",
        headers: { Origin: BASE, "x-csrf-token": csrf.token, cookie },
      });
      lastStatus = response.status;
    }
    assert.equal(lastStatus, 429);
  });
});

describe("signup and confirm", () => {
  it("rejects signup without the age checkbox and never calls Supabase", async () => {
    const before = signupCalls.length;
    const csrf = await csrfPair();
    const response = await fetch(`${BASE}/signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        "x-csrf-token": csrf.token,
        cookie: csrf.cookie,
      },
      body: JSON.stringify({ email: "new@example.com", password: "password12", ageConfirmed: false }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "AGE_REQUIRED");
    assert.equal(signupCalls.length, before);
  });

  it("carries waitlist intent through the signup confirm redirect", async () => {
    const csrf = await csrfPair();
    const response = await fetch(`${BASE}/signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        "x-csrf-token": csrf.token,
        cookie: csrf.cookie,
      },
      body: JSON.stringify({
        email: "plain@example.com",
        password: "password12",
        ageConfirmed: true,
      }),
    });
    assert.equal(response.status, 200);
    assert.doesNotMatch(signupUrls.at(-1), /intent/);
  });

  it("signs up through the server when age, Origin, and CSRF are present", async () => {
    const csrf = await csrfPair();
    const response = await fetch(`${BASE}/signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        "x-csrf-token": csrf.token,
        cookie: csrf.cookie,
      },
      body: JSON.stringify({
        email: "new@example.com",
        password: "password12",
        ageConfirmed: true,
        intent: "waitlist",
      }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.session, true);
    assert.equal(signupCalls.at(-1).email, "new@example.com");
    assert.match(signupUrls.at(-1), /intent%3Dwaitlist|intent=waitlist/);
  });

  it("shows an honest error when auth confirm verify fails", async () => {
    const failed = await fetch(`${BASE}/auth/confirm?token_hash=bad-hash&type=signup`);
    const html = await failed.text();
    assert.equal(failed.status, 400);
    assert.match(html, /This link could not be confirmed/);
    assert.doesNotMatch(html, /You're on the list for photo enhance/);

    const ok = await fetch(`${BASE}/auth/confirm?token_hash=good-hash&type=signup`, { redirect: "manual" });
    assert.equal(ok.status, 302);
    assert.equal(ok.headers.get("location"), "/account");
    assert.equal(verifyCalls.at(-1).token_hash, "good-hash");
  });

  it("joins the waitlist on confirm only when intent=waitlist is present", async () => {
    const beforePlain = rpcCalls.length;
    const plain = await fetch(`${BASE}/auth/confirm?token_hash=plain-hash&type=signup`, { redirect: "manual" });
    assert.equal(plain.status, 302);
    assert.equal(plain.headers.get("location"), "/account");
    assert.equal(rpcCalls.length, beforePlain);
    const plainCookie = cookieHeader(plain);
    const plainStatus = await fetch(`${BASE}/api/waitlist-status`, { headers: { cookie: plainCookie } });
    assert.equal((await plainStatus.json()).onList, false);

    const beforeWaitlist = rpcCalls.length;
    const waitlist = await fetch(`${BASE}/auth/confirm?token_hash=waitlist-hash&type=signup&intent=waitlist`, { redirect: "manual" });
    assert.equal(waitlist.status, 302);
    assert.equal(waitlist.headers.get("location"), "/waitlist/confirmed");
    assert.equal(rpcCalls.length, beforeWaitlist + 1);
    assert.equal(rpcCalls.at(-1).auth, "Bearer user-token-4");
    const waitlistCookie = cookieHeader(waitlist);
    const waitlistStatus = await fetch(`${BASE}/api/waitlist-status`, { headers: { cookie: waitlistCookie } });
    const statusBody = await waitlistStatus.json();
    assert.equal(statusBody.onList, true);
  });

  it("sends recovery confirm to the reset page", async () => {
    const response = await fetch(`${BASE}/auth/confirm?token_hash=good-hash&type=recovery`, { redirect: "manual" });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/reset-password");
  });
});

describe("account delete security", () => {
  it("returns 403 for a cross-origin delete and never reaches the backend", async () => {
    const before = deleteCalls.length;
    const csrf = await csrfPair();
    const cookie = await signIn("user-token", csrf);
    const response = await fetch(`${BASE}/account/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
        "x-csrf-token": csrf.token,
        cookie,
      },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    assert.equal(response.status, 403);
    assert.equal(deleteCalls.length, before);
  });

  it("returns 403 for a missing or wrong CSRF token and never reaches the backend", async () => {
    const before = deleteCalls.length;
    const csrf = await csrfPair();
    const cookie = await signIn("user-token", csrf);
    const missing = await fetch(`${BASE}/account/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        cookie,
      },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    assert.equal(missing.status, 403);
    const wrong = await fetch(`${BASE}/account/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        "x-csrf-token": "00000000-0000-4000-8000-000000000000",
        cookie,
      },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    assert.equal(wrong.status, 403);
    assert.equal(deleteCalls.length, before);
  });

  it("forwards a valid delete to the mocked backend", async () => {
    const csrf = await csrfPair();
    const cookie = await signIn("user-token", csrf);
    const response = await fetch(`${BASE}/account/delete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        "x-csrf-token": csrf.token,
        cookie,
      },
      body: JSON.stringify({ confirm: "  DELETE  " }),
    });
    assert.equal(response.status, 200);
    assert.equal(deleteCalls.at(-1).auth, "Bearer user-token");
  });
});
