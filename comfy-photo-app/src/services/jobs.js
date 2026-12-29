import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "../db/database.js";
import { config } from "../lib/config.js";

export async function createJob(userId, file, prompt) {
  if (!file || !file.size) throw new Error("Choose a photo to edit.");
  if (!file.type.startsWith("image/") || !["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("Use a JPEG, PNG, or WebP image.");
  if (file.size > config.maxUpload) throw new Error(`Choose an image smaller than ${Math.floor(config.maxUpload / 1048576)} MB.`);
  if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 1000) throw new Error("Describe the edit in 3 to 1,000 characters.");
  await fs.mkdir(config.uploads, { recursive: true });
  const id = randomUUID();
  const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" }[file.type];
  const inputPath = path.join(config.uploads, `${id}${ext}`);
  await fs.writeFile(inputPath, Buffer.from(await file.arrayBuffer()), { flag: "wx", mode: 0o600 });
  db.prepare("INSERT INTO jobs(id,user_id,status,prompt,input_path) VALUES(?,?,'queued',?,?)").run(id, userId, prompt.trim(), inputPath);
  return getJob(userId, id);
}
export function getJob(userId, id) {
  const row = db.prepare("SELECT id,status,prompt,output_json,error,created_at,updated_at FROM jobs WHERE id=? AND user_id=?").get(id, userId);
  if (!row) return null;
  let output = null;
  try { output = row.output_json ? JSON.parse(row.output_json) : null; } catch { /* Ignore invalid historical data. */ }
  return { id: row.id, status: row.status, prompt: row.prompt, output, error: row.error, createdAt: row.created_at, updatedAt: row.updated_at };
}
export function listJobs(userId) {
  return db.prepare("SELECT id FROM jobs WHERE user_id=? ORDER BY created_at DESC LIMIT 30").all(userId).map(({ id }) => getJob(userId, id));
}
