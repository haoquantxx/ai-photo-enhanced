/**
 * Background worker for Photo Enhanced (src/worker.js).
 * Claims queued photo edit jobs and runs src/jobs/handlers/comfy-edit.js.
 */

import { db } from "./db/database.js";
import { handleComfyEdit } from "./jobs/handlers/comfy-edit.js";

const claim = db.prepare(
  "UPDATE jobs SET status='processing',updated_at=datetime('now') WHERE id=(SELECT id FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1) AND status='queued' RETURNING *"
);
const complete = db.prepare("UPDATE jobs SET status='complete',output_json=?,comfy_prompt_id=?,updated_at=datetime('now') WHERE id=?");
const fail = db.prepare("UPDATE jobs SET status='failed',error=?,updated_at=datetime('now') WHERE id=?");

export async function runOnce() {
  const job = claim.get();
  if (!job) return { processed: false };
  try {
    const { output, promptId } = await handleComfyEdit(job);
    complete.run(JSON.stringify(output), promptId, job.id);
    console.log(`Completed photo job ${job.id}`);
    return { processed: true, jobId: job.id, output };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "ComfyUI job failed.";
    fail.run(message, job.id);
    console.error(`Photo job ${job.id} failed: ${message}`);
    return { processed: true, jobId: job.id, error: message };
  }
}

export async function startWorker() {
  console.log("ComfyUI photo worker is running.");
  db.prepare("UPDATE jobs SET status='queued',updated_at=datetime('now') WHERE status='processing'").run();
  while (true) {
    const outcome = await runOnce();
    if (!outcome.processed) await new Promise((resolve) => setTimeout(resolve, 900));
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"))) {
  void startWorker();
}
