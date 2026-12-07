const $ = (selector) => document.querySelector(selector);
const menu = $(".menu-toggle");
const nav = $(".nav");
menu?.addEventListener("click", () => {
  const isOpen = nav?.classList.toggle("open") ?? false;
  menu.setAttribute("aria-expanded", String(isOpen));
  menu.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
});
async function api(path, options = {}) {
  const response = await fetch(path, { credentials: "same-origin", ...options });
  const data = response.headers.get("content-type")?.includes("application/json") ? await response.json() : {};
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}
function message(text, isError = false) { const node = $(`[data-form-message]`); if (!node) return; node.textContent = text; node.classList.toggle("error", isError); }

const authForm = $("#auth-form");
if (authForm) {
  let creating = false;
  const switcher = $(`[data-auth-switch]`);
  switcher.addEventListener("click", () => {
    creating = !creating;
    $("[data-auth-title]").textContent = creating ? "Make a little space." : "Welcome back.";
    $("[data-auth-copy]").textContent = creating ? "Create an account for your photo workspace." : "Sign in to see your recent photo edits.";
    $(`[data-auth-submit]`).innerHTML = creating ? "Create account <span>↗</span>" : "Sign in <span>↗</span>";
    $(`[data-switch-copy]`).textContent = creating ? "Already have an account?" : "New to the studio?";
    switcher.textContent = creating ? "Sign in" : "Create an account";
    authForm.elements.password.autocomplete = creating ? "new-password" : "current-password";
    message("");
  });
  authForm.addEventListener("submit", async (event) => {
    event.preventDefault(); const button = authForm.querySelector("button[type=submit]"); button.disabled = true; message("");
    try {
      const form = new FormData(authForm);
      await api(creating ? "/api/auth/register" : "/api/auth/login", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({email:form.get("email"),password:form.get("password")}) });
      location.href = "/dashboard";
    } catch (error) { message(error.message, true); button.disabled = false; }
  });
}

const dashboard = $("#edit-form");
if (dashboard) {
  const account = $(`[data-account]`);
  const logout = $(`[data-logout]`);
  const input = dashboard.elements.photo;
  const preview = $(`[data-preview]`);
  let pollTimer;
  async function loadJobs() {
    try {
      const { jobs } = await api("/api/jobs");
      const list = $(`[data-jobs]`); list.replaceChildren();
      if (!jobs.length) { const p = document.createElement("p"); p.className="empty"; p.textContent="Your photo edits will appear here."; list.append(p); return; }
      for (const job of jobs) {
        const row = document.createElement("article"); row.className="job";
        const img = document.createElement("img"); img.alt="";
        const detail = document.createElement("div"); const title=document.createElement("strong"); title.textContent=job.prompt; const status=document.createElement("small"); status.textContent=job.status === "failed" ? `Could not finish: ${job.error}` : `${job.status[0].toUpperCase()}${job.status.slice(1)} · ${new Date(`${job.createdAt.replace(" ","T")}Z`).toLocaleString()}`; detail.append(title,status);
        row.append(img,detail);
        if(job.status === "complete") { img.src=`/api/jobs/${encodeURIComponent(job.id)}/image`; const link=document.createElement("a"); link.href=img.src; link.download=`photo-edit-${job.id}.png`; link.textContent="Open ↗"; row.append(link); }
        else { img.src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='52' height='52'%3E%3Crect width='52' height='52' fill='%23e7ecdf'/%3E%3C/svg%3E"; row.append(document.createElement("span")); }
        list.append(row);
      }
      if(jobs.some((job)=>job.status === "queued" || job.status === "processing")) { clearTimeout(pollTimer); pollTimer=setTimeout(loadJobs,2500); }
    } catch (error) { message(error.message,true); }
  }
  input.addEventListener("change", () => {
    const file=input.files[0]; if(!file) return;
    $(`[data-file-label]`).textContent=file.name;
    preview.src=URL.createObjectURL(file); preview.hidden=false;
  });
  dashboard.addEventListener("submit", async (event) => {
    event.preventDefault(); const button=dashboard.querySelector("button[type=submit]"); button.disabled=true; message("Sending your photo to the job queue…");
    try { const result=await api("/api/jobs",{method:"POST",body:new FormData(dashboard)}); dashboard.elements.prompt.value=""; message("Edit queued. This page will update as ComfyUI processes it."); await loadJobs(); }
    catch(error) { message(error.message,true); }
    finally { button.disabled=false; }
  });
  $(`[data-refresh]`).addEventListener("click",loadJobs);
  logout.addEventListener("click",async()=>{try{await api("/api/auth/logout",{method:"POST"});location.href="/";}catch(error){message(error.message,true);}});
  api("/api/auth/me").then(({user})=>{if(!user){location.href="/auth";return;}account.textContent=user.email;logout.hidden=false;loadJobs();}).catch(()=>{location.href="/auth";});
}
