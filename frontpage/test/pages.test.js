import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, it, before, after } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4179;
const BASE = `http://127.0.0.1:${PORT}`;

let child;

async function waitForServer() {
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
}

before(async () => {
  child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", SUPABASE_URL: "", SUPABASE_ANON_KEY: "" },
    stdio: "ignore",
  });
  await waitForServer();
});

after(() => {
  child?.kill("SIGTERM");
});

describe("pages", () => {
  it("renders the landing page with waitlist copy and no prices or downloads", async () => {
    const response = await fetch(`${BASE}/`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /Better light\. Still you\./);
    assert.match(html, /Join the waitlist/);
    assert.match(html, /\/signup\?product=ai-photo-enhanced&amp;intent=waitlist/);
    assert.match(html, /Sign in/);
    assert.match(html, /photo enhance/);
    assert.doesNotMatch(html, /Face Enhanced/);
    assert.doesNotMatch(html, /\[PLACEHOLDER\]/);
    assert.doesNotMatch(html, /\[CONFIRM\]/);
    assert.doesNotMatch(html, /\$\d/);
    assert.doesNotMatch(html, /TestFlight|\.dmg|download/i);
  });

  it("renders sign-in, sign-up, privacy, terms, and contact", async () => {
    for (const path of ["/signin", "/signup", "/privacy", "/terms", "/contact", "/forgot-password"]) {
      const response = await fetch(`${BASE}${path}`);
      const html = await response.text();
      assert.equal(response.status, 200, path);
      assert.match(html, /photo enhance/);
    }
    const signup = await (await fetch(`${BASE}/signup?product=ai-photo-enhanced&intent=waitlist`)).text();
    assert.match(signup, /By creating an account you agree to the/);
    assert.match(signup, /Privacy Policy/);
    const privacy = await (await fetch(`${BASE}/privacy`)).text();
    const terms = await (await fetch(`${BASE}/terms`)).text();
    assert.match(privacy, /being finalised/);
    assert.match(terms, /being finalised/);
    const home = await (await fetch(`${BASE}/`)).text();
    assert.match(home, /<span>Join the waitlist<\/span>/);
  });

  it("redirects /app to sign-in when signed out", async () => {
    const response = await fetch(`${BASE}/app`, { redirect: "manual" });
    assert.equal(response.status, 302);
    assert.match(response.headers.get("location"), /^\/signin/);
  });

  it("redirects /waitlist/confirmed to sign-in when signed out", async () => {
    const response = await fetch(`${BASE}/waitlist/confirmed?product=ai-photo-enhanced`, { redirect: "manual" });
    assert.equal(response.status, 302);
    assert.match(response.headers.get("location"), /^\/signin/);
  });

  it("has no POST /api/waitlist endpoint", async () => {
    const response = await fetch(`${BASE}/api/waitlist`, { method: "POST" });
    assert.equal(response.status, 404);
  });

  it("serves runtime config without requiring secrets", async () => {
    const response = await fetch(`${BASE}/api/config`);
    const body = await response.json();
    assert.equal(body.configured, false);
    assert.equal(body.product, "ai-photo-enhanced");
  });
});

describe("copy file", () => {
  it("contains no bracket markers", async () => {
    const copy = await readFile(join(ROOT, "copy.json"), "utf8");
    assert.doesNotMatch(copy, /\[PLACEHOLDER\]|\[CONFIRM\]|Face Enhanced/);
  });
});
