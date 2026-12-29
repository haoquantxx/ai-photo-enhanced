(() => {
  const accountEl = document.getElementById("account-email");
  const logoutBtn = document.getElementById("logout-btn");
  const planPill = document.getElementById("plan-status-pill");
  const upgradeBtn = document.getElementById("upgrade-pro-btn");
  const jobsEl = document.getElementById("jobs-list");
  const form = document.getElementById("edit-form");
  const photoInput = document.getElementById("photo");
  const preview = document.getElementById("photo-preview");
  const fileLabel = document.getElementById("file-label");
  const formMsg = document.getElementById("form-message");
  const refreshBtn = document.getElementById("refresh-jobs");

  function renderJobs(list) {
    if (!jobsEl) return;
    jobsEl.innerHTML = "";
    if (!list.length) {
      jobsEl.innerHTML = '<p class="muted">No photo edits queued yet. Upload a photo above to start.</p>';
      return;
    }
    for (const job of list) {
      const card = document.createElement("div");
      card.className = "job-card";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = job.prompt || "Photo enhancement";
      const meta = document.createElement("div");
      meta.className = "muted";
      meta.textContent = `Status: ${job.status}${job.error ? ` — ${job.error}` : ""}`;
      info.append(title, meta);
      card.appendChild(info);
      if (job.status === "complete" && job.output) {
        const img = document.createElement("img");
        img.src = `/api/jobs/${encodeURIComponent(job.id)}/image`;
        img.alt = "Edited output";
        card.appendChild(img);
      }
      jobsEl.appendChild(card);
    }
  }

  async function refreshJobs() {
    const res = await fetch("/api/jobs");
    if (res.status === 401) {
      window.location.href = "/auth.html?mode=signin";
      return;
    }
    const data = await res.json().catch(() => ({}));
    renderJobs(data.jobs || []);
  }

  async function init() {
    const meRes = await fetch("/api/auth/me");
    const me = await meRes.json().catch(() => ({}));
    if (!me?.user) {
      window.location.href = "/auth.html?mode=signin";
      return;
    }
    if (accountEl) accountEl.textContent = me.user.email;
    await refreshJobs();

    const billRes = await fetch("/api/billing/status");
    if (billRes.ok) {
      const bill = await billRes.json();
      if (planPill) planPill.textContent = bill.paid ? `Plan: Pro (${bill.status})` : "Plan: Free";
      if (bill.paid && upgradeBtn) upgradeBtn.hidden = true;
    }
  }

  if (photoInput) {
    photoInput.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      if (!file) return;
      if (fileLabel) fileLabel.textContent = file.name;
      if (preview) {
        preview.src = URL.createObjectURL(file);
        preview.hidden = false;
      }
    });
  }

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (formMsg) formMsg.textContent = "Uploading and queuing job...";
      const res = await fetch("/api/jobs", { method: "POST", body: new FormData(form) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (formMsg) formMsg.textContent = "Queued! Worker will process via ComfyUI.";
        form.reset();
        if (preview) preview.hidden = true;
        await refreshJobs();
      } else if (formMsg) {
        formMsg.textContent = data.error || "Could not enqueue edit job.";
      }
    });
  }

  if (refreshBtn) refreshBtn.addEventListener("click", refreshJobs);

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/";
    });
  }

  if (upgradeBtn) {
    upgradeBtn.addEventListener("click", async () => {
      upgradeBtn.disabled = true;
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      upgradeBtn.disabled = false;
      if (res.ok && data.url) window.location.href = data.url;
      else alert(data.error || "Stripe checkout is not configured yet.");
    });
  }

  const bugBtn = document.getElementById("open-bug-modal");
  const bugDialog = document.getElementById("bug-dialog");
  const bugForm = document.getElementById("bug-form");
  const bugCancel = document.getElementById("bug-cancel");
  const bugStatus = document.getElementById("bug-status");
  if (bugBtn && bugDialog) {
    bugBtn.addEventListener("click", () => { if (bugStatus) bugStatus.textContent = ""; bugDialog.showModal(); });
    if (bugCancel) bugCancel.addEventListener("click", () => bugDialog.close());
    if (bugForm) {
      bugForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const res = await fetch("/api/bugs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: document.getElementById("bug-subject")?.value?.trim() || "",
            description: document.getElementById("bug-description")?.value?.trim() || "",
            page: window.location.pathname,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          if (bugStatus) bugStatus.textContent = "Bug report saved. Thank you!";
          bugForm.reset();
          setTimeout(() => bugDialog.close(), 900);
        } else if (bugStatus) {
          bugStatus.textContent = data.error || "Could not submit bug report.";
        }
      });
    }
  }

  const chatToggle = document.getElementById("support-chat-toggle");
  const chatClose = document.getElementById("support-chat-close");
  const chatPanel = document.getElementById("support-chat-panel");
  const chatForm = document.getElementById("support-chat-form");
  const chatInput = document.getElementById("support-chat-input");
  const chatMessages = document.getElementById("support-messages");
  if (chatToggle && chatPanel) {
    const toggle = (open) => { chatPanel.hidden = !open; chatToggle.setAttribute("aria-expanded", String(open)); };
    chatToggle.addEventListener("click", () => toggle(chatPanel.hidden));
    if (chatClose) chatClose.addEventListener("click", () => toggle(false));
    if (chatForm && chatInput && chatMessages) {
      chatForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = chatInput.value.trim();
        if (!text) return;
        const userP = document.createElement("p");
        userP.className = "support-msg user";
        userP.textContent = text;
        chatMessages.appendChild(userP);
        chatInput.value = "";
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
        });
        const data = await res.json().catch(() => ({}));
        const botP = document.createElement("p");
        botP.className = "support-msg bot";
        botP.textContent = data.reply || data.error || "No response.";
        chatMessages.appendChild(botP);
        chatMessages.scrollTop = chatMessages.scrollHeight;
      });
    }
  }

  init();
})();
