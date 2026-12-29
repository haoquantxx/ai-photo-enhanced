import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const config = {
  root,
  host: process.env.HOST || "127.0.0.1",
  port: Number(process.env.PORT || 3030),
  secret: process.env.SESSION_SECRET || "local-development-secret-change-before-deploy",
  database: path.resolve(root, process.env.DATABASE_PATH || "./temp/photo-studio.sqlite"),
  uploads: path.resolve(root, process.env.UPLOAD_DIR || "./temp/uploads"),
  maxUpload: Math.min(100, Math.max(1, Number(process.env.MAX_UPLOAD_MB || 20))) * 1024 * 1024,
  comfyUrl: (process.env.COMFYUI_URL || "http://127.0.0.1:8188").replace(/\/$/, ""),
  comfyClientId: process.env.COMFYUI_CLIENT_ID || "photo-studio",
  workflow: path.resolve(root, process.env.COMFYUI_WORKFLOW_PATH || "./workflows/photo-edit-api.json"),
  imageNode: process.env.COMFYUI_IMAGE_NODE_ID || "1",
  promptNode: process.env.COMFYUI_PROMPT_NODE_ID || "6",
  negativeNode: process.env.COMFYUI_NEGATIVE_NODE_ID || "7",
  outputNode: process.env.COMFYUI_OUTPUT_NODE_ID || "9",
};
