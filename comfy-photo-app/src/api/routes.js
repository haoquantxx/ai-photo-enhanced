/**
 * Thin HTTP API routes for Photo Enhanced (src/api/routes.js).
 * Architecture Rule #2: Never touches src/db/ directly — delegates exclusively to src/services/*.
 */

import { authenticate, clearSession, createSession, currentUser, register } from "../services/auth.js";
import { createJob, getJob, listJobs } from "../services/jobs.js";
import { getBillingStatus, handleWebhook, isSupabaseConfigured, startCheckout } from "../services/billing.js";
import { askSupport, isAiConfigured, submitBug } from "../services/support.js";
import { config } from "../lib/config.js";

const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers });
const originAllowed = (request) => {
  const origin = request.headers.get("origin");
  return !origin || new URL(origin).host === new URL(request.url).host;
};
async function bodyJson(request) {
  const text = await request.text();
  if (text.length > 32_000) throw new Error("Request is too large.");
  return JSON.parse(text || "{}");
}

export async function route(request) {
  const { pathname } = new URL(request.url);
  const method = request.method.toUpperCase();
  if (method !== "GET" && pathname !== "/api/billing/webhook" && !originAllowed(request)) {
    return json({ error: "Request origin was not accepted." }, 403);
  }
  try {
    if (pathname === "/api/health" && method === "GET") {
      return json({
        ok: true,
        supabaseConfigured: isSupabaseConfigured(),
        billingConfigured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID),
        aiConfigured: isAiConfigured(),
      });
    }
    if (pathname === "/api/bugs" && method === "POST") {
      const user = await currentUser(request.headers.get("cookie"));
      const report = await submitBug(user, await bodyJson(request));
      return json({ ok: true, report }, 201);
    }
    if (pathname === "/api/chat" && method === "POST") {
      const data = await bodyJson(request);
      const result = await askSupport({ message: data.message, provider: data.provider });
      return json({ ok: true, ...result });
    }
    if (pathname === "/api/billing/webhook" && method === "POST") {
      const raw = await request.text();
      return json(await handleWebhook(raw, request.headers.get("stripe-signature")));
    }
    if (pathname === "/api/billing/status" && method === "GET") {
      const user = await currentUser(request.headers.get("cookie"));
      if (!user) return json({ error: "Sign in to check subscription status." }, 401);
      return json(await getBillingStatus(user));
    }
    if (pathname === "/api/billing/checkout" && method === "POST") {
      const user = await currentUser(request.headers.get("cookie"));
      if (!user) return json({ error: "Sign in to manage billing." }, 401);
      const data = await bodyJson(request);
      const origin = new URL(request.url).origin;
      const result = await startCheckout(user, { priceId: data.priceId, origin });
      if (!result.configured) return json({ error: result.error, configured: false }, 503);
      if (result.error) return json({ error: result.error }, 502);
      return json({ ok: true, id: result.id, url: result.url });
    }
    if ((pathname === "/api/auth/me" || pathname === "/api/auth/session") && method === "GET") {
      return json({ user: await currentUser(request.headers.get("cookie")) });
    }
    if ((pathname === "/api/auth/register" || pathname === "/api/auth/signup") && method === "POST") {
      const data = await bodyJson(request);
      const user = await register(String(data.email || ""), String(data.password || ""));
      return json({ user: { id: user.id, email: user.email } }, 201, { "set-cookie": createSession(user.id, user.accessToken) });
    }
    if ((pathname === "/api/auth/login" || pathname === "/api/auth/signin") && method === "POST") {
      const data = await bodyJson(request);
      const user = await authenticate(String(data.email || ""), String(data.password || ""));
      return user
        ? json({ user: { id: user.id, email: user.email } }, 200, { "set-cookie": createSession(user.id, user.accessToken) })
        : json({ error: "Email or password was not recognized." }, 401);
    }
    if ((pathname === "/api/auth/logout" || pathname === "/api/auth/signout") && method === "POST") {
      return json({ ok: true }, 200, { "set-cookie": clearSession(request.headers.get("cookie")) });
    }
    if (pathname.startsWith("/api/jobs")) {
      const user = await currentUser(request.headers.get("cookie"));
      if (!user) return json({ error: "Sign in to use the photo studio." }, 401);
      if (pathname === "/api/jobs" && method === "GET") return json({ jobs: listJobs(user.id) });
      if (pathname === "/api/jobs" && method === "POST") {
        const form = await request.formData();
        const job = await createJob(user.id, form.get("photo"), String(form.get("prompt") || ""));
        return json({ job }, 202);
      }
      const match = pathname.match(/^\/api\/jobs\/([0-9a-f-]+)(?:\/image)?$/i);
      if (match) {
        const job = getJob(user.id, match[1]);
        if (!job) return json({ error: "Photo edit not found." }, 404);
        if (pathname.endsWith("/image")) {
          if (!job.output) return json({ error: "The edited photo is not ready." }, 409);
          const query = new URLSearchParams({ filename: job.output.filename, subfolder: job.output.subfolder || "", type: job.output.type || "output" });
          const result = await fetch(`${config.comfyUrl}/view?${query}`);
          if (!result.ok) return json({ error: "ComfyUI could not return the edited photo." }, 502);
          return new Response(result.body, { headers: { "content-type": result.headers.get("content-type") || "image/png", "cache-control": "private, no-store", "content-disposition": "inline" } });
        }
        return json({ job });
      }
    }
    return json({ error: "Route not found." }, 404);
  } catch (error) {
    if (error?.code === "ERR_SQLITE_CONSTRAINT_UNIQUE") return json({ error: "An account with this email already exists." }, 409);
    const status = error?.status || 400;
    return json({ error: error instanceof Error ? error.message : "Request could not be completed." }, status);
  }
}
