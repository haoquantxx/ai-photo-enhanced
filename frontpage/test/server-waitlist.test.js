import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { describe, it, before, after } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP_PORT = 4181;
const AUTH_PORT = 4182;
const BASE = `http://127.0.0.1:${APP_PORT}`;

let app;
let auth;
const rpcCalls = [];

function listen(server, port) {
  return new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
}

before(async () => {
  auth = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    if (req.url === "/auth/v1/user") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ email: "pat@example.com", id: "user-1" }));
      return;
    }
    if (req.url === "/rest/v1/rpc/join_waitlist") {
      rpcCalls.push({
        auth: req.headers.authorization,
        body: JSON.parse(body || "{}"),
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: rpcCalls.length > 1 ? "already_on_list" : "added" }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await listen(auth, AUTH_PORT);

  app = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(APP_PORT),
      HOST: "127.0.0.1",
      SUPABASE_URL: `http://127.0.0.1:${AUTH_PORT}`,
      SUPABASE_ANON_KEY: "anon",
      ACCOUNT_DELETE_URL: "",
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
});

describe("server waitlist", () => {
  it("calls join_waitlist(p_product) as the signed-in user", async () => {
    const session = await fetch(`${BASE}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: "user-token" }),
    });
    assert.equal(session.status, 200);
    const cookie = session.headers.get("set-cookie");
    assert.match(cookie, /pe_session=/);

    const first = await fetch(`${BASE}/waitlist`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ email: "should-not-be-used@example.com" }),
    });
    assert.equal(first.status, 200);
    assert.equal((await first.json()).status, "added");
    assert.equal(rpcCalls[0].auth, "Bearer user-token");
    assert.deepEqual(rpcCalls[0].body, { p_product: "ai-photo-enhanced" });
    assert.equal(rpcCalls[0].body.p_email, undefined);

    const second = await fetch(`${BASE}/waitlist`, {
      method: "POST",
      headers: { cookie },
    });
    assert.equal((await second.json()).status, "already_on_list");
  });

  it("returns an honest error when account deletion is unavailable", async () => {
    const session = await fetch(`${BASE}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: "user-token" }),
    });
    const cookie = session.headers.get("set-cookie");
    const response = await fetch(`${BASE}/account/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNT_DELETE_UNAVAILABLE");
  });
});
