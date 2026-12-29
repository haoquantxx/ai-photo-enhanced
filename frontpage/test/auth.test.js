import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAuthAdapter } from "../public/js/auth.js";

function memoryStore() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(body);
    },
    async json() {
      return body;
    },
  };
}

describe("auth adapter", () => {
  it("signs in against this server and never calls Supabase from the browser", async () => {
    const calls = [];
    const adapter = createAuthAdapter({
      config: { configured: true },
      storage: memoryStore(),
      csrfToken: "csrf-1",
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        if (String(url) === "/signin") {
          return jsonResponse(200, { ok: true, email: "pat@example.com" });
        }
        if (String(url) === "/api/session") {
          return jsonResponse(200, { email: "pat@example.com" });
        }
        return jsonResponse(404, {});
      },
    });

    const result = await adapter.signIn({ email: "pat@example.com", password: "password12" });
    assert.equal(result.email, "pat@example.com");
    assert.deepEqual(await adapter.getUser(), { email: "pat@example.com" });
    assert.equal(calls[0].url, "/signin");
    assert.equal(calls[0].init.headers["x-csrf-token"], "csrf-1");
    assert.equal(calls.some((call) => call.url.includes("supabase") || call.url.includes("/auth/v1/")), false);
  });

  it("posts sign-up to this server with the age confirmation", async () => {
    const calls = [];
    const adapter = createAuthAdapter({
      config: { configured: true },
      storage: memoryStore(),
      csrfToken: "csrf-1",
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        return jsonResponse(200, { ok: true, email: "pat@example.com", session: true, needsVerification: false });
      },
    });
    await adapter.signUp({
      email: "pat@example.com",
      password: "password12",
      ageConfirmed: true,
      intent: "waitlist",
    });
    assert.equal(calls[0].url, "/signup");
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      email: "pat@example.com",
      password: "password12",
      ageConfirmed: true,
      intent: "waitlist",
    });
  });

  it("uses a generic error for failed sign-in", async () => {
    const adapter = createAuthAdapter({
      config: { configured: true },
      storage: memoryStore(),
      csrfToken: "csrf-1",
      fetchImpl: async () => jsonResponse(401, { error: "INVALID_CREDENTIALS" }),
    });
    await assert.rejects(() => adapter.signIn({ email: "pat@example.com", password: "nope" }), {
      code: "INVALID_CREDENTIALS",
    });
  });

  it("throws SIGN_IN_NOT_OPEN when config is missing", async () => {
    const adapter = createAuthAdapter({
      config: { configured: false },
      storage: memoryStore(),
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    await assert.rejects(() => adapter.signIn({ email: "pat@example.com", password: "password12" }), {
      code: "SIGN_IN_NOT_OPEN",
    });
  });

  it("clears the session on signOut", async () => {
    const storage = memoryStore();
    const adapter = createAuthAdapter({
      config: { configured: true },
      storage,
      csrfToken: "csrf-1",
      fetchImpl: async (url) => {
        if (String(url) === "/signin") return jsonResponse(200, { ok: true, email: "pat@example.com" });
        if (String(url) === "/api/session") return jsonResponse(200, { ok: true });
        return jsonResponse(401, {});
      },
    });
    await adapter.signIn({ email: "pat@example.com", password: "password12" });
    await adapter.signOut();
    assert.equal(storage.getItem("photo-enhance-user"), null);
  });

  it("does not expose a browser joinWaitlist helper on the module", async () => {
    const mod = await import("../public/js/auth.js");
    assert.equal(mod.joinWaitlist, undefined);
  });
});
