import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAuthAdapter, joinWaitlist } from "../public/js/auth.js";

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
  it("signs in against a mocked Supabase and returns the email", async () => {
    const calls = [];
    const adapter = createAuthAdapter({
      config: { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "anon" },
      storage: memoryStore(),
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        if (String(url).includes("/auth/v1/token")) {
          return jsonResponse(200, {
            access_token: "tok",
            refresh_token: "ref",
            user: { email: "pat@example.com" },
          });
        }
        if (String(url).includes("/auth/v1/user")) {
          return jsonResponse(200, { email: "pat@example.com" });
        }
        return jsonResponse(404, {});
      },
    });

    const result = await adapter.signIn({ email: "pat@example.com", password: "password12" });
    assert.equal(result.email, "pat@example.com");
    assert.deepEqual(await adapter.getUser(), { email: "pat@example.com" });
    assert.equal(calls[0].init.headers.apikey, "anon");
  });

  it("uses a generic error for failed sign-in", async () => {
    const adapter = createAuthAdapter({
      config: { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "anon" },
      storage: memoryStore(),
      fetchImpl: async () => jsonResponse(400, { error: "invalid_grant", error_description: "Invalid login credentials" }),
    });
    await assert.rejects(() => adapter.signIn({ email: "pat@example.com", password: "nope" }), {
      code: "INVALID_CREDENTIALS",
    });
  });

  it("throws SIGN_IN_NOT_OPEN when config is missing", async () => {
    const adapter = createAuthAdapter({
      config: { supabaseUrl: "", supabaseAnonKey: "" },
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
      config: { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "anon" },
      storage,
      fetchImpl: async (url) => {
        if (String(url).includes("/logout")) return jsonResponse(204, {});
        return jsonResponse(200, {
          access_token: "tok",
          user: { email: "pat@example.com" },
        });
      },
    });
    await adapter.signIn({ email: "pat@example.com", password: "password12" });
    await adapter.signOut();
    assert.equal(await adapter.getUser(), null);
  });
});

describe("joinWaitlist", () => {
  it("posts to join_waitlist with the signed-in token", async () => {
    let seen;
    const result = await joinWaitlist({
      product: "ai-photo-enhanced",
      email: "pat@example.com",
      accessToken: "user-token",
      config: { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "anon" },
      fetchImpl: async (url, init) => {
        seen = { url, init };
        return jsonResponse(200, null);
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.status, "added");
    assert.equal(seen.url, "https://example.supabase.co/rest/v1/rpc/join_waitlist");
    assert.equal(seen.init.headers.Authorization, "Bearer user-token");
    assert.deepEqual(JSON.parse(seen.init.body), {
      p_email: "pat@example.com",
      p_product: "ai-photo-enhanced",
      p_consent: true,
    });
  });

  it("does not fake success when the function is missing", async () => {
    await assert.rejects(
      () =>
        joinWaitlist({
          product: "ai-photo-enhanced",
          email: "pat@example.com",
          accessToken: "user-token",
          config: { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "anon" },
          fetchImpl: async () => jsonResponse(404, { message: "not found" }),
        }),
      { code: "WAITLIST_NOT_OPEN" },
    );
  });
});
