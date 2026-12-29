(() => {
  async function loadAccountMenu() {
    const slot = document.getElementById("mm-account-menu");
    if (!slot) return;
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      if (!data?.user) return;
      slot.innerHTML = "";
      const link = document.createElement("a");
      link.className = "btn btn-primary";
      link.href = "/dashboard.html";
      link.textContent = "Open studio";
      slot.appendChild(link);
    } catch {
      // Guest state
    }
  }

  function initAuthForm() {
    const form = document.getElementById("auth-form");
    if (!form) return;
    const params = new URLSearchParams(window.location.search);
    let mode = params.get("mode") === "signup" ? "signup" : "signin";
    const title = document.getElementById("auth-title");
    const submitBtn = document.getElementById("auth-submit");
    const toggleBtn = document.getElementById("auth-toggle");
    const msg = document.getElementById("auth-message");

    const syncMode = () => {
      if (title) title.textContent = mode === "signup" ? "Create your account" : "Sign in to Photo Enhanced";
      if (submitBtn) submitBtn.textContent = mode === "signup" ? "Create account" : "Sign in";
      if (toggleBtn) toggleBtn.textContent = mode === "signup" ? "Already have an account? Sign in" : "Need an account? Sign up";
    };
    syncMode();

    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        mode = mode === "signup" ? "signin" : "signup";
        syncMode();
      });
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (msg) msg.textContent = "";
      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/signin";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        window.location.href = "/dashboard.html";
      } else if (msg) {
        msg.textContent = data.error || "Authentication failed.";
      }
    });
  }

  loadAccountMenu();
  initAuthForm();
})();
