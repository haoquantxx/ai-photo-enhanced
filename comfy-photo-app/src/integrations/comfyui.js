import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../lib/config.js";

async function checked(response) {
  if (!response.ok) throw new Error(`ComfyUI returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response;
}
export async function submitJob(job) {
  const workflow = JSON.parse(await fs.readFile(config.workflow, "utf8"));
  const imageNode = workflow[config.imageNode];
  const promptNode = workflow[config.promptNode];
  if (!imageNode?.inputs || !promptNode?.inputs) throw new Error("Workflow node IDs do not match COMFYUI_IMAGE_NODE_ID and COMFYUI_PROMPT_NODE_ID.");
  const source = new Blob([await fs.readFile(job.input_path)], { type: "application/octet-stream" });
  const form = new FormData(); form.append("image", source, `${job.id}${path.extname(job.input_path)}`); form.append("overwrite", "true");
  const upload = await checked(await fetch(`${config.comfyUrl}/upload/image`, { method: "POST", body: form })).then((r) => r.json());
  imageNode.inputs.image = [upload.subfolder, upload.name].filter(Boolean).join("/");
  promptNode.inputs.text = job.prompt;
  if (config.negativeNode && workflow[config.negativeNode]?.inputs?.text !== undefined) workflow[config.negativeNode].inputs.text = "";
  const clientId = `${config.comfyClientId}-${job.id}`;
  const socket = new globalThis.WebSocket(`${config.comfyUrl.replace(/^http/, "ws")}/ws?clientId=${encodeURIComponent(clientId)}`);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", () => reject(new Error("Could not connect to ComfyUI progress socket.")), { once: true }); });
  try {
    const result = await checked(await fetch(`${config.comfyUrl}/prompt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: workflow, client_id: clientId }) })).then((r) => r.json());
    return { promptId: result.prompt_id, socket };
  } catch (error) { socket.close(); throw error; }
}
export function waitForOutput(promptId, socket) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error("ComfyUI job timed out after 30 minutes.")), 30 * 60 * 1000);
    const finish = (error, value) => { clearTimeout(timeout); socket.close(); error ? reject(error) : resolve(value); };
    socket.addEventListener("message", async ({ data }) => {
      try {
        const message = JSON.parse(typeof data === "string" ? data : await data.text());
        if (message.type === "execution_error" && message.data?.prompt_id === promptId) return finish(new Error(message.data.exception_message || "ComfyUI could not complete this edit."));
        if (message.type === "executed" && message.data?.prompt_id === promptId && message.data?.node === config.outputNode) finish(null, message.data.output?.images?.[0] || null);
      } catch (error) { finish(error); }
    });
    socket.addEventListener("error", () => finish(new Error("Lost the ComfyUI progress connection.")), { once: true });
  });
}
