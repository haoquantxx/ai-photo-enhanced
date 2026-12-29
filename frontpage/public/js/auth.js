function readConfig(config) {
  return {
    configured: Boolean(config?.configured),
  };
}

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

export function createAuthAdapter(options = {}) {
  const config = readConfig(options.config || {});
  const fetchImpl = options.fetchImpl || globalThis.fetch.bind(globalThis);
  const storage = options.storage || globalThis.sessionStorage || memoryStore();
  const listeners = new Set();
  const USER_KEY = "photo-enhance-user";

  function emit() {
    const user = getStoredUser();
    for (const cb of listeners) cb(user);
  }

  function getStoredUser() {
    try {
      const raw = storage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveUser(user) {
    if (!user?.email) {
      storage.removeItem(USER_KEY);
      emit();
      return null;
    }
    const next = { email: user.email };
    storage.setItem(USER_KEY, JSON.stringify(next));
    emit();
    return next;
  }

  function notConfigured() {
    const error = new Error("SIGN_IN_NOT_OPEN");
    error.code = "SIGN_IN_NOT_OPEN";
    return error;
  }

  async function csrfToken() {
    if (options.csrfToken) return options.csrfToken;
    const meta = globalThis.document?.querySelector('meta[name="csrf-token"]');
    if (meta?.content) return meta.content;
    const response = await fetchImpl("/api/csrf", { credentials: "same-origin" });
    const body = await response.json();
    return body.csrfToken || "";
  }

  async function localFetch(path, init = {}) {
    const token = await csrfToken();
    const headers = {
      "Content-Type": "application/json",
      "x-csrf-token": token,
      ...(init.headers || {}),
    };
    const response = await fetchImpl(path, {
      credentials: "same-origin",
      ...init,
      headers,
    });
    let body = null;
    const text = await response.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = { message: text };
      }
    }
    return { response, body };
  }

  function throwFrom(body, fallback) {
    const error = new Error(body?.error || fallback);
    error.code = body?.error || fallback;
    throw error;
  }

  async function signUp({ email, password, ageConfirmed, intent }) {
    if (!config.configured) throw notConfigured();
    const { response, body } = await localFetch("/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, ageConfirmed: ageConfirmed === true, intent: intent || "" }),
    });
    if (response.status === 429) throwFrom({ error: "RATE_LIMITED" }, "RATE_LIMITED");
    if (response.status === 403) throwFrom({ error: "FORBIDDEN" }, "FORBIDDEN");
    if (!response.ok) throwFrom(body, "SIGNUP_FAILED");
    if (body?.session) saveUser({ email: body.email || email });
    return {
      email: body?.email || email,
      needsVerification: Boolean(body?.needsVerification),
      session: Boolean(body?.session),
      waitlist: body?.waitlist || null,
    };
  }

  async function signIn({ email, password }) {
    if (!config.configured) throw notConfigured();
    const { response, body } = await localFetch("/signin", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 429) throwFrom({ error: "RATE_LIMITED" }, "RATE_LIMITED");
    if (!response.ok) throwFrom(body, "INVALID_CREDENTIALS");
    saveUser({ email: body?.email || email });
    return { email: body?.email || email };
  }

  async function signOut() {
    try {
      await localFetch("/api/session", { method: "DELETE", body: "{}" });
    } catch {
      // Local sign-out still proceeds.
    }
    storage.removeItem(USER_KEY);
    try {
      globalThis.localStorage?.removeItem("photo-enhance-auth");
      globalThis.localStorage?.removeItem("pe-waitlist:ai-photo-enhanced");
      globalThis.sessionStorage?.removeItem("pe-waitlist:ai-photo-enhanced");
    } catch {
      // Ignore storage access errors.
    }
    emit();
  }

  async function getUser() {
    try {
      const response = await fetchImpl("/api/session", { credentials: "same-origin" });
      if (!response.ok) {
        storage.removeItem(USER_KEY);
        emit();
        return null;
      }
      const body = await response.json();
      if (!body?.email) return null;
      return saveUser({ email: body.email });
    } catch {
      return getStoredUser();
    }
  }

  function onAuthChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  async function requestPasswordReset(email) {
    if (!config.configured) throw notConfigured();
    const { response, body } = await localFetch("/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    if (response.status === 429) throwFrom({ error: "RATE_LIMITED" }, "RATE_LIMITED");
    if (!response.ok && body?.error === "SIGN_IN_NOT_OPEN") throwFrom(body, "SIGN_IN_NOT_OPEN");
    return { ok: true };
  }

  async function updatePassword(password) {
    const { response, body } = await localFetch("/reset-password", {
      method: "POST",
      body: JSON.stringify({ password }),
    });
    if (!response.ok) throwFrom(body, "TOKEN_INVALID");
    return { ok: true };
  }

  async function joinWaitlist() {
    const { response, body } = await localFetch("/waitlist", {
      method: "POST",
      body: "{}",
    });
    if (response.status === 429) throwFrom({ error: "RATE_LIMITED" }, "RATE_LIMITED");
    if (!response.ok) throwFrom(body, "WAITLIST_NOT_OPEN");
    return body;
  }

  async function waitlistStatus() {
    const response = await fetchImpl("/api/waitlist-status", { credentials: "same-origin" });
    if (!response.ok) throwFrom({ error: "unauthorized" }, "unauthorized");
    return response.json();
  }

  function isConfigured() {
    return config.configured;
  }

  return {
    signUp,
    signIn,
    signOut,
    getUser,
    onAuthChange,
    requestPasswordReset,
    updatePassword,
    joinWaitlist,
    waitlistStatus,
    isConfigured,
  };
}
