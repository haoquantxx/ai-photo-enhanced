/**
 * ComfyUI photo edit job handler (src/jobs/handlers/comfy-edit.js).
 * Executed exclusively by src/worker.js.
 */

import { submitJob, waitForOutput } from "../../integrations/comfyui.js";
import { removeUpload } from "../../storage/uploads.js";

export async function handleComfyEdit(job) {
  try {
    const submitted = await submitJob(job);
    const output = await waitForOutput(submitted.promptId, submitted.socket);
    if (!output?.filename) {
      throw new Error("ComfyUI completed without returning an image. Check the configured SaveImage node.");
    }
    return { output, promptId: submitted.promptId };
  } finally {
    await removeUpload(job?.input_path);
  }
}
