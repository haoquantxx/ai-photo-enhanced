const THEME_KEY = "photo-enhance-theme";

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    btn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    btn.innerHTML =
      theme === "dark"
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  });
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light");
}

document.addEventListener("click", (event) => {
  const toggle = event.target.closest("[data-theme-toggle]");
  if (toggle) {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  }
  const pwToggle = event.target.closest("[data-pw-toggle]");
  if (pwToggle) {
    const input = document.getElementById(pwToggle.getAttribute("data-pw-toggle"));
    if (input) {
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      pwToggle.setAttribute("aria-pressed", showing ? "false" : "true");
      pwToggle.innerHTML = showing ? "<span>Show</span>" : "<span>Hide</span>";
    }
  }
});

initTheme();
initHeaderAuth();
initMenu();
clearLegacyWaitlistFlags();

function csrfToken() {
  return document.querySelector('meta[name="csrf-token"]')?.content || "";
}

function clearLegacyWaitlistFlags() {
  try {
    localStorage.removeItem("pe-waitlist:ai-photo-enhanced");
    sessionStorage.removeItem("pe-waitlist:ai-photo-enhanced");
    localStorage.removeItem("photo-enhance-auth");
  } catch {
    // Ignore storage access errors.
  }
}

async function initHeaderAuth() {
  const guest = document.querySelectorAll("[data-auth-guest]");
  const signedIn = document.querySelectorAll("[data-auth-user]");
  if (!guest.length && !signedIn.length) return;
  let user = null;
  try {
    const response = await fetch("/api/session", { credentials: "same-origin" });
    if (response.ok) user = await response.json();
  } catch {
    user = null;
  }
  guest.forEach((el) => {
    el.hidden = Boolean(user);
  });
  signedIn.forEach((el) => {
    el.hidden = !user;
  });
  document.querySelectorAll("[data-sign-out]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await fetch("/api/session", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken() },
        body: "{}",
      });
      window.location.assign("/");
    });
  });
}

function initMenu() {
  const toggle = document.querySelector("[data-menu-toggle]");
  const nav = document.getElementById(toggle?.getAttribute("aria-controls") || "");
  if (!toggle || !nav) return;

  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    nav.classList.toggle("is-open", open);
    document.body.classList.toggle("menu-open", open);
    if (open) {
      const first = nav.querySelector("a");
      first?.focus();
    } else {
      toggle.focus();
    }
  };

  toggle.addEventListener("click", () => {
    setOpen(toggle.getAttribute("aria-expanded") !== "true");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
      setOpen(false);
    }
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setOpen(false));
  });
}

export async function loadConfig() {
  const response = await fetch("/api/config");
  return response.json();
}

export function passwordMeetsRules(password) {
  return password.length >= 10 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

export function bindPasswordRules(input, list) {
  if (!input || !list) return;
  const update = () => {
    const value = input.value;
    const rules = {
      len: value.length >= 10,
      letter: /[A-Za-z]/.test(value),
      num: /\d/.test(value),
    };
    list.querySelectorAll("[data-pw-rule]").forEach((item) => {
      const key = item.getAttribute("data-pw-rule");
      const met = Boolean(rules[key]);
      item.setAttribute("data-met", value ? String(met) : "");
      const icon = item.querySelector("[data-rule-icon]");
      if (icon) icon.textContent = !value ? "•" : met ? "✓" : "✕";
    });
  };
  input.addEventListener("input", update);
  update();
}

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
