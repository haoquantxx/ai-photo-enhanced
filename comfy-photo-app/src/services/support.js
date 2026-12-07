import { randomUUID } from "node:crypto";
import { defaultStore as supabase } from "../db/supabase-store.js";
import { chat as aiChat, settings as aiSettings } from "../ai/index.js";

export async function submitBug(user, data = {}) {
  const title = String(data.title || "").trim().slice(0, 140);
  const description = String(data.description || data.message || "").trim().slice(0, 4000);
  if (!title || !description) {
    const err = new Error("Bug title and description are required.");
    err.status = 400;
    throw err;
  }
  const report = {
    id: randomUUID(),
    title,
    description,
    page: String(data.page || "/dashboard.html").slice(0, 200),
    createdAt: new Date().toISOString(),
  };
  if (supabase.configured()) await supabase.addBugReport(user || null, report);
  return report;
}

export async function askSupport({ message, provider } = {}) {
  return aiChat({ message, provider });
}

export function isAiConfigured() {
  return aiSettings().configured;
}
