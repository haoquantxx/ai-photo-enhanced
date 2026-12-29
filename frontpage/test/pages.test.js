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
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: "127.0.0.1",
      SUPABASE_URL: "",
      SUPABASE_ANON_KEY: "",
      ACCOUNT_DELETE_URL: "",
      BILLING_ENABLED: "0",
    },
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
    assert.match(html, /Add about 15 good photos of you, and this Mac app fixes the lighting on ones that didn't turn out\./);
    assert.match(html, /Join the waitlist/);
    assert.match(html, /\/signup\?product=ai-photo-enhanced&amp;intent=waitlist/);
    assert.match(html, /Sign in/);
    assert.match(html, /Create account/);
    assert.match(html, /photo enhance/);
    assert.match(html, /Clear about where your photos go/);
    assert.match(html, /Not yet\. You can join the waitlist now\./);
    assert.match(html, /name="csrf-token"/);
    assert.match(html, /aria-controls="site-nav"/);
    assert.doesNotMatch(html, /Face Enhanced/);
    assert.doesNotMatch(html, /\[PLACEHOLDER\]/);
    assert.doesNotMatch(html, /\[CONFIRM\]/);
    assert.doesNotMatch(html, /saved on your Mac/);
    assert.doesNotMatch(html, /skin texture/);
    assert.doesNotMatch(html, /\$\d/);
    assert.doesNotMatch(html, /TestFlight|\.dmg|download/i);
    assert.doesNotMatch(html, />Ready</);
    assert.match(html, /href="\/privacy"/);
    assert.match(html, /href="\/terms"/);
  });

  it("renders sign-in, sign-up, privacy, terms, and contact", async () => {
    for (const path of ["/signin", "/signup", "/privacy", "/terms", "/contact", "/forgot-password"]) {
      const response = await fetch(`${BASE}${path}`);
      const html = await response.text();
      assert.equal(response.status, 200, path);
      assert.match(html, /photo enhance/);
      assert.match(html, /name="csrf-token"/);
    }
    const signup = await (await fetch(`${BASE}/signup?product=ai-photo-enhanced&intent=waitlist`)).text();
    assert.match(signup, /I'm 16 or older/);
    assert.match(signup, /Sign-up is 16\+\. By creating an account you agree to the/);
    assert.match(signup, /href="\/privacy"/);
    assert.match(signup, /href="\/terms"/);
    assert.match(signup, /<span>Sign in<\/span>/);
    const signin = await (await fetch(`${BASE}/signin`)).text();
    const signinHeader = signin.split("</header>")[0];
    assert.match(signinHeader, /<span>Create account<\/span>/);
    assert.doesNotMatch(signinHeader, /<span>Sign in<\/span>/);
    assert.match(signin, /data-join-waitlist/);
    const privacy = await (await fetch(`${BASE}/privacy`)).text();
    const terms = await (await fetch(`${BASE}/terms`)).text();
    assert.match(privacy, /being finalised/);
    assert.match(terms, /being finalised/);
    const home = await (await fetch(`${BASE}/`)).text();
    assert.match(home, /<span>Join the waitlist<\/span>/);
    assert.match(home, /<span>How it will work<\/span>/);
  });

  it("redirects guests from gated routes", async () => {
    const app = await fetch(`${BASE}/app`, { redirect: "manual" });
    assert.equal(app.status, 302);
    assert.equal(app.headers.get("location"), "/");
    for (const path of ["/waitlist/confirmed?product=ai-photo-enhanced", "/account"]) {
      const response = await fetch(`${BASE}${path}`, { redirect: "manual" });
      assert.equal(response.status, 302, path);
      assert.match(response.headers.get("location"), /^\/signin/);
    }
  });

  it("rejects waitlist, signup, and account deletion without Origin and CSRF", async () => {
    const waitlist = await fetch(`${BASE}/waitlist`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(waitlist.status, 403);
    const signup = await fetch(`${BASE}/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "pat@example.com", password: "password12", ageConfirmed: true }),
    });
    assert.equal(signup.status, 403);
    const del = await fetch(`${BASE}/account/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    assert.equal(del.status, 403);
  });

  it("has no POST /api/waitlist endpoint", async () => {
    const response = await fetch(`${BASE}/api/waitlist`, { method: "POST" });
    assert.equal(response.status, 404);
  });

  it("serves runtime config without requiring secrets and keeps billing off", async () => {
    const response = await fetch(`${BASE}/api/config`);
    const body = await response.json();
    assert.equal(body.configured, false);
    assert.equal(body.product, "ai-photo-enhanced");
    assert.equal(body.billingEnabled, false);
    assert.equal(body.supabaseAnonKey, undefined);
  });

  it("returns 404 for billing routes and serves no billing strings", async () => {
    for (const path of ["/api/billing/status", "/api/billing/checkout", "/billing", "/pricing"]) {
      const response = await fetch(`${BASE}${path}`);
      assert.equal(response.status, 404, path);
    }
    const pages = ["/", "/signin", "/signup", "/account", "/js/auth-pages.js", "/js/site.js", "/shared.css"];
    for (const path of pages) {
      const response = await fetch(`${BASE}${path}`, { redirect: "manual" });
      if (response.status !== 200) continue;
      const text = await response.text();
      assert.doesNotMatch(text, /Upgrade Pro|BILLING_ENABLED|plan Free|pricing/i, path);
    }
  });

  it("does not serve the old app dashboard", async () => {
    const response = await fetch(`${BASE}/app.html`);
    assert.equal(response.status, 404);
  });
});

describe("copy file", () => {
  it("contains no bracket markers", async () => {
    const copy = await readFile(join(ROOT, "copy.json"), "utf8");
    assert.doesNotMatch(copy, /\[PLACEHOLDER\]|\[CONFIRM\]|Face Enhanced/);
    assert.match(copy, /You're on the list for photo enhance\./);
  });
});
