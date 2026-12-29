const STORAGE_KEY = "photo-enhance-auth";

function readConfig(config) {
  const supabaseUrl = String(config?.supabaseUrl || "").replace(/\/$/, "");
  const supabaseAnonKey = String(config?.supabaseAnonKey || "");
  return {
    supabaseUrl,
    supabaseAnonKey,
    configured: Boolean(supabaseUrl && supabaseAnonKey),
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
  const storage = options.storage || globalThis.localStorage || memoryStore();
  const listeners = new Set();

  function emit() {
    const user = getStoredUser();
    for (const cb of listeners) cb(user);
  }

  function getStoredSession() {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function getStoredUser() {
    const session = getStoredSession();
    const email = session?.user?.email;
    return email ? { email } : null;
  }

  function saveSession(payload) {
    const access = payload?.access_token;
    const refresh = payload?.refresh_token;
    const email = payload?.user?.email || payload?.email;
    if (!access || !email) {
      storage.removeItem(STORAGE_KEY);
      emit();
      return null;
    }
    const session = {
      access_token: access,
      refresh_token: refresh || "",
      user: { email },
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(session));
    emit();
    return session;
  }

  function notConfigured() {
    const error = new Error("SIGN_IN_NOT_OPEN");
    error.code = "SIGN_IN_NOT_OPEN";
    return error;
  }

  async function authFetch(path, init = {}) {
    if (!config.configured) throw notConfigured();
    const headers = {
      apikey: config.supabaseAnonKey,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    };
    const response = await fetchImpl(`${config.supabaseUrl}${path}`, {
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

  async function signUp({ email, password }) {
    const { response, body } = await authFetch("/auth/v1/signup", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 429) {
      const error = new Error("RATE_LIMITED");
      error.code = "RATE_LIMITED";
      throw error;
    }
    if (!response.ok) {
      const message = String(body?.msg || body?.error_description || body?.message || "");
      if (/already|registered|exists/i.test(message) || response.status === 422) {
        const error = new Error("ACCOUNT_EXISTS");
        error.code = "ACCOUNT_EXISTS";
        throw error;
      }
      if (/password/i.test(message)) {
        const error = new Error("WEAK_PASSWORD");
        error.code = "WEAK_PASSWORD";
        throw error;
      }
      const error = new Error("SIGNUP_FAILED");
      error.code = "SIGNUP_FAILED";
      throw error;
    }
    if (body?.access_token) saveSession(body);
    return {
      email: body?.user?.email || email,
      needsVerification: !body?.access_token,
      session: Boolean(body?.access_token),
    };
  }

  async function signIn({ email, password }) {
    const { response, body } = await authFetch("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 429) {
      const error = new Error("RATE_LIMITED");
      error.code = "RATE_LIMITED";
      throw error;
    }
    if (!response.ok) {
      const error = new Error("INVALID_CREDENTIALS");
      error.code = "INVALID_CREDENTIALS";
      throw error;
    }
    saveSession(body);
    return { email: body?.user?.email || email };
  }

  async function signOut() {
    const session = getStoredSession();
    if (config.configured && session?.access_token) {
      try {
        await authFetch("/auth/v1/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
      } catch {
        // Local sign-out still proceeds.
      }
    }
    storage.removeItem(STORAGE_KEY);
    emit();
  }

  async function getUser() {
    const session = getStoredSession();
    if (!session?.access_token) return null;
    if (!config.configured) return getStoredUser();
    try {
      const { response, body } = await authFetch("/auth/v1/user", {
        method: "GET",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) {
        storage.removeItem(STORAGE_KEY);
        emit();
        return null;
      }
      const email = body?.email;
      if (!email) return null;
      saveSession({ ...session, user: { email } });
      return { email };
    } catch {
      return getStoredUser();
    }
  }

  function onAuthChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  async function requestPasswordReset(email) {
    const redirectTo = options.redirectTo || "";
    const { response } = await authFetch("/auth/v1/recover", {
      method: "POST",
      body: JSON.stringify({ email, redirect_to: redirectTo }),
    });
    if (response.status === 429) {
      const error = new Error("RATE_LIMITED");
      error.code = "RATE_LIMITED";
      throw error;
    }
    return { ok: true };
  }

  async function updatePassword(password) {
    const session = getStoredSession();
    if (!session?.access_token) {
      const error = new Error("TOKEN_INVALID");
      error.code = "TOKEN_INVALID";
      throw error;
    }
    const { response } = await authFetch("/auth/v1/user", {
      method: "PUT",
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      const error = new Error("TOKEN_INVALID");
      error.code = "TOKEN_INVALID";
      throw error;
    }
    return { ok: true };
  }

  function getAccessToken() {
    return getStoredSession()?.access_token || "";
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
    getAccessToken,
    isConfigured,
  };
}

export async function joinWaitlist({ product, email, accessToken, config, fetchImpl }) {
  const supabaseUrl = String(config?.supabaseUrl || "").replace(/\/$/, "");
  const supabaseAnonKey = String(config?.supabaseAnonKey || "");
  if (!supabaseUrl || !supabaseAnonKey || !accessToken) {
    const error = new Error("WAITLIST_NOT_OPEN");
    error.code = "WAITLIST_NOT_OPEN";
    throw error;
  }
  const doFetch = fetchImpl || globalThis.fetch.bind(globalThis);
  const response = await doFetch(`${supabaseUrl}/rest/v1/rpc/join_waitlist`, {
    method: "POST",
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_email: email,
      p_product: product,
      p_consent: true,
    }),
  });
  if (!response.ok) {
    const error = new Error("WAITLIST_NOT_OPEN");
    error.code = "WAITLIST_NOT_OPEN";
    throw error;
  }
  let status = "added";
  try {
    const payload = await response.json();
    if (payload && (payload.status === "already_on_list" || payload.status === "added")) {
      status = payload.status;
    }
  } catch {
    // PR #16 join_waitlist() returns void; treat a repeat local success as already on the list.
  }
  const storage = globalThis.localStorage;
  const key = `pe-waitlist:${product}:${String(email || "").toLowerCase()}`;
  if (storage) {
    if (storage.getItem(key) === "1") status = "already_on_list";
    storage.setItem(key, "1");
  }
  return { ok: true, status };
}
