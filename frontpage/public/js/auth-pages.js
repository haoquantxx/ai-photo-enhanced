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
  return {
    product: params.get("product") || PRODUCT,
    intent: params.get("intent") || "",
  };
}

function setBusy(form, busy) {
  form.querySelectorAll("input, button").forEach((el) => {
    el.disabled = busy;
  });
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.setAttribute("aria-busy", busy ? "true" : "false");
}

function showJoinWaitlist() {
  const form = $("[data-auth-form]");
  const panel = $("[data-join-waitlist]");
  if (form) form.hidden = true;
  if (panel) panel.hidden = false;
}

async function joinAndConfirm(adapter) {
  try {
    await adapter.joinWaitlist();
    window.location.assign("/waitlist/confirmed");
  } catch (error) {
    if (error.code === "RATE_LIMITED") {
      showAlert($("[data-form-alert]"), "Too many waitlist attempts. Try again later.");
      return;
    }
    window.location.assign("/waitlist/confirmed");
  }
}

async function bootAuthPage() {
  const page = document.body.getAttribute("data-page");
  if (!page || page === "waitlist-confirmed" || page === "account" || page === "check-email") return;
  const config = await loadConfig();
  const adapter = createAuthAdapter({ config });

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

  const { intent } = waitlistParams();

  if (page === "signin") {
    const user = await adapter.getUser();
    if (user && intent === "waitlist") {
      showJoinWaitlist();
    } else if (user) {
      window.location.replace("/account");
      return;
    }
  }

  if (page === "signup") {
    const user = await adapter.getUser();
    if (user) {
      window.location.replace(intent === "waitlist" ? "/signin?product=ai-photo-enhanced&intent=waitlist" : "/account");
      return;
    }
    bindPasswordRules($("#signup-pw"), $("#signup-pw-rules"));
  }

  if (page === "reset-password") {
    bindPasswordRules($("#reset-pw"), $("#reset-pw-rules"));
    const user = await adapter.getUser();
    if (!user) {
      $("[data-reset-form]")?.setAttribute("hidden", "");
      $("[data-reset-expired]")?.removeAttribute("hidden");
    }
  }

  $("[data-join-waitlist-btn]")?.addEventListener("click", async () => {
    await joinAndConfirm(adapter);
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertEl = $("[data-form-alert]");
    showAlert(alertEl, "");
    const emailInput = form.querySelector('input[type="email"]');
    const passwordInput = form.querySelector('input[name="password"]');
    const ageInput = form.querySelector('input[name="ageConfirmed"]');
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
    if (page === "signup") {
      if (!ageInput?.checked) {
        setFieldError(ageInput, form.querySelector("[data-error-age]"), "Confirm that you're 16 or older.");
        return;
      }
      setFieldError(ageInput, form.querySelector("[data-error-age]"), "");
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
        if (intent === "waitlist") {
          showJoinWaitlist();
        } else {
          window.location.assign("/account");
        }
      } else if (page === "signup") {
        const result = await adapter.signUp({
          email,
          password,
          ageConfirmed: true,
          intent: intent === "waitlist" ? "waitlist" : "",
        });
        if (result.needsVerification) {
          sessionStorage.setItem("photo-enhance-check-email", email);
          window.location.assign(`/check-email?flow=signup&${WAITLIST_QS}`);
        } else if (intent === "waitlist") {
          window.location.assign("/waitlist/confirmed");
        } else {
          window.location.assign("/account");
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
      } else if (error.code === "AGE_REQUIRED") {
        showAlert(alertEl, "Confirm that you're 16 or older.");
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
  if (document.body.getAttribute("data-page") !== "waitlist-confirmed") return;
  const config = await loadConfig();
  const adapter = createAuthAdapter({ config });
  const user = await adapter.getUser();
  if (!user) {
    window.location.replace(`/signin?${WAITLIST_QS}`);
    return;
  }

  document.querySelectorAll("[data-waitlist-email]").forEach((el) => {
    el.textContent = user.email;
  });

  let state = "join";
  try {
    const status = await adapter.waitlistStatus();
    if (status?.onList && status?.already) state = "already-on-list";
    else if (status?.onList) state = "new";
    else state = "join";
  } catch {
    state = "not-open";
  }

  $("[data-wl-new]").hidden = state !== "new";
  $("[data-wl-already]").hidden = state !== "already-on-list";
  $("[data-wl-join]").hidden = state !== "join";
  $("[data-wl-closed]").hidden = state !== "not-open";

  $("[data-join-waitlist-btn]")?.addEventListener("click", async () => {
    await joinAndConfirm(adapter);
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
      const token = document.querySelector('meta[name="csrf-token"]')?.content || "";
      const response = await fetch("/account/delete", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "x-csrf-token": token },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      if (!response.ok) {
        showAlert(alertEl, "Account deletion isn't available yet.");
        return;
      }
      await adapter.signOut();
      window.location.assign("/");
    } catch {
      showAlert(alertEl, "Account deletion isn't available yet.");
    }
  });
}

async function bootCheckEmail() {
  if (document.body.getAttribute("data-page") !== "check-email") return;
  const email = sessionStorage.getItem("photo-enhance-check-email") || "";
  const target = $("[data-check-email]");
  if (target && email) target.textContent = email;
}

bootAuthPage();
bootWaitlistPage();
bootAccountPage();
bootCheckEmail();
