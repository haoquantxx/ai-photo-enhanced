import { createAuthAdapter } from "./auth.js";
import { bindPasswordRules, isEmail, loadConfig, passwordMeetsRules } from "./site.js";

const PRODUCT = "ai-photo-enhanced";
const WAITLIST_QS = `product=${PRODUCT}&intent=waitlist`;

function $(sel, root = document) {
  return root.querySelector(sel);
}

function showAlert(el, message) {
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || "";
}

function setFieldError(input, errorEl, message) {
  if (!input || !errorEl) return;
  if (message) {
    input.setAttribute("aria-invalid", "true");
    errorEl.hidden = false;
    errorEl.textContent = message;
  } else {
    input.removeAttribute("aria-invalid");
    errorEl.hidden = true;
    errorEl.textContent = "";
  }
}

function waitlistParams() {
  const params = new URLSearchParams(window.location.search);
  const product = params.get("product") || PRODUCT;
  const intent = params.get("intent") || "waitlist";
  return { product, intent };
}

async function persistSession(adapter) {
  const token = adapter.getAccessToken();
  if (!token) return;
  const response = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ access_token: token }),
  });
  if (!response.ok) {
    const error = new Error("WAITLIST_NOT_OPEN");
    error.code = "WAITLIST_NOT_OPEN";
    throw error;
  }
}

async function finishWaitlist(adapter) {
  await persistSession(adapter);
  try {
    const response = await fetch("/waitlist", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error("WAITLIST_NOT_OPEN");
    const result = await response.json();
    const state = result.status === "already_on_list" ? "already-on-list" : "new";
    window.location.assign(`/waitlist/confirmed?product=${PRODUCT}&state=${state}`);
  } catch {
    window.location.assign(`/waitlist/confirmed?product=${PRODUCT}&state=not-open`);
  }
}

function setBusy(form, busy) {
  form.querySelectorAll("input, button").forEach((el) => {
    el.disabled = busy;
  });
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.setAttribute("aria-busy", busy ? "true" : "false");
}

async function bootAuthPage() {
  const page = document.body.getAttribute("data-page");
  if (!page || page === "waitlist-confirmed" || page === "app") return;
  const config = await loadConfig();
  const adapter = createAuthAdapter({
    config,
    redirectTo: `${window.location.origin}/reset-password?${WAITLIST_QS}`,
  });

  const closed = $("[data-auth-closed]");
  const form = $("[data-auth-form]");
  if (!config.configured) {
    if (closed) closed.hidden = false;
    if (form) {
      form.querySelectorAll("input, button").forEach((el) => {
        el.disabled = true;
      });
    }
    return;
  }

  if (page === "signin" || page === "signup") {
    const user = await adapter.getUser();
    if (user) {
      await finishWaitlist(adapter);
      return;
    }
  }

  if (page === "signup") bindPasswordRules($("#signup-pw"), $("#signup-pw-rules"));
  if (page === "reset-password") {
    bindPasswordRules($("#reset-pw"), $("#reset-pw-rules"));
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const access = hash.get("access_token");
    if (access) {
      localStorage.setItem(
        "photo-enhance-auth",
        JSON.stringify({
          access_token: access,
          refresh_token: hash.get("refresh_token") || "",
          user: { email: "pending" },
        }),
      );
    } else if (!adapter.getAccessToken()) {
      $("[data-reset-form]")?.setAttribute("hidden", "");
      $("[data-reset-expired]")?.removeAttribute("hidden");
    }
  }

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertEl = $("[data-form-alert]");
    showAlert(alertEl, "");
    const emailInput = form.querySelector('input[type="email"]');
    const passwordInput = form.querySelector('input[name="password"]');
    const email = emailInput ? emailInput.value.trim() : "";
    const password = passwordInput ? passwordInput.value : "";

    if (emailInput) {
      if (!email) setFieldError(emailInput, form.querySelector("[data-error-email]"), "Enter your email.");
      else if (!isEmail(email)) setFieldError(emailInput, form.querySelector("[data-error-email]"), "Enter a valid email address.");
      else setFieldError(emailInput, form.querySelector("[data-error-email]"), "");
    }
    if (passwordInput && page !== "forgot-password") {
      if (!password) setFieldError(passwordInput, form.querySelector("[data-error-password]"), "Enter your password.");
      else setFieldError(passwordInput, form.querySelector("[data-error-password]"), "");
    }
    if (emailInput && (!email || !isEmail(email))) return;
    if (passwordInput && page !== "forgot-password" && !password) return;

    if ((page === "signup" || page === "reset-password") && !passwordMeetsRules(password)) {
      setFieldError(passwordInput, form.querySelector("[data-error-password]"), "Use at least 10 characters, with a letter and a number.");
      return;
    }

    setBusy(form, true);
    try {
      if (page === "signin") {
        await adapter.signIn({ email, password });
        await finishWaitlist(adapter);
      } else if (page === "signup") {
        const result = await adapter.signUp({ email, password });
        if (result.needsVerification) {
          sessionStorage.setItem("photo-enhance-check-email", email);
          window.location.assign(`/check-email?flow=signup&${WAITLIST_QS}`);
        } else {
          await finishWaitlist(adapter);
        }
      } else if (page === "forgot-password") {
        await adapter.requestPasswordReset(email);
        sessionStorage.setItem("photo-enhance-check-email", email);
        window.location.assign(`/check-email?flow=reset&${WAITLIST_QS}`);
      } else if (page === "reset-password") {
        await adapter.updatePassword(password);
        window.location.assign(`/signin?${WAITLIST_QS}`);
      }
    } catch (error) {
      if (error.code === "SIGN_IN_NOT_OPEN" || error.code === "WAITLIST_NOT_OPEN") {
        showAlert(alertEl, "Sign-in isn't open yet.");
      } else if (error.code === "RATE_LIMITED") {
        showAlert(alertEl, "Too many attempts. Wait a moment and try again.");
      } else if (error.code === "ACCOUNT_EXISTS") {
        showAlert(alertEl, "An account with this email already exists. Sign in or reset your password.");
      } else if (page === "signin") {
        showAlert(alertEl, "Email or password didn't match.");
      } else if (page === "forgot-password") {
        showAlert(alertEl, "If an account exists for that email, a reset link is on the way.");
      } else {
        showAlert(alertEl, "Nothing was changed. Try again.");
      }
    } finally {
      setBusy(form, false);
    }
  });
}

async function bootWaitlistPage() {
  const page = document.body.getAttribute("data-page");
  if (page !== "waitlist-confirmed" && page !== "app") return;
  const config = await loadConfig();
  const adapter = createAuthAdapter({ config });
  const user = await adapter.getUser();
  if (!user) {
    window.location.replace(`/signin?${WAITLIST_QS}`);
    return;
  }

  if (page === "app") {
    window.location.replace(`/waitlist/confirmed?product=${PRODUCT}`);
    return;
  }

  document.querySelectorAll("[data-waitlist-email]").forEach((el) => {
    el.textContent = user.email;
  });

  const params = new URLSearchParams(window.location.search);
  let state = params.get("state") || "";
  if (!state) {
    try {
      const response = await fetch("/waitlist", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("WAITLIST_NOT_OPEN");
      const result = await response.json();
      state = result.status === "already_on_list" ? "already-on-list" : "new";
    } catch {
      state = "not-open";
    }
  }

  $("[data-wl-new]").hidden = state !== "new";
  $("[data-wl-already]").hidden = state !== "already-on-list";
  $("[data-wl-closed]").hidden = state !== "not-open";

  document.querySelectorAll("[data-sign-out]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await adapter.signOut();
      await fetch("/api/session", { method: "DELETE" });
      window.location.assign("/");
    });
  });
}

async function bootAccountPage() {
  if (document.body.getAttribute("data-page") !== "account") return;
  const config = await loadConfig();
  const adapter = createAuthAdapter({ config });
  const user = await adapter.getUser();
  if (!user) {
    window.location.replace(`/signin?${WAITLIST_QS}`);
    return;
  }
  const emailEl = $("[data-account-email]");
  if (emailEl) emailEl.textContent = user.email;

  const form = $("[data-delete-form]");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertEl = $("[data-form-alert]");
    showAlert(alertEl, "");
    const confirmValue = form.querySelector('input[name="confirm"]')?.value.trim() || "";
    if (confirmValue !== "DELETE") {
      showAlert(alertEl, "Type DELETE to confirm.");
      return;
    }
    try {
      const response = await fetch("/account/delete", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      if (!response.ok) {
        showAlert(alertEl, "Account deletion isn't available yet.");
        return;
      }
      await adapter.signOut();
      await fetch("/api/session", { method: "DELETE" });
      window.location.assign("/");
    } catch {
      showAlert(alertEl, "Account deletion isn't available yet.");
    }
  });

  $("[data-sign-out]")?.addEventListener("click", async () => {
    await adapter.signOut();
    await fetch("/api/session", { method: "DELETE" });
    window.location.assign("/");
  });
}

async function bootCheckEmail() {
  if (document.body.getAttribute("data-page") !== "check-email") return;
  const email = sessionStorage.getItem("photo-enhance-check-email") || "";
  const target = $("[data-check-email]");
  if (target && email) target.textContent = email;
}

async function bootVerifyEmail() {
  if (document.body.getAttribute("data-page") !== "verify-email") return;
  const config = await loadConfig();
  const adapter = createAuthAdapter({ config });
  const user = await adapter.getUser();
  if (user) await finishWaitlist(adapter);
}

bootAuthPage();
bootWaitlistPage();
bootAccountPage();
bootCheckEmail();
bootVerifyEmail();
