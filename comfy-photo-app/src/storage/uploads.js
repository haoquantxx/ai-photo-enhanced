/**
 * Safe temporary upload storage helpers (src/storage/uploads.js).
 */

import fs from "node:fs/promises";
import path from "node:path";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isAllowedImageType(mimeType) {
  return ALLOWED_TYPES.has(String(mimeType || "").toLowerCase());
}

export async function removeUpload(filePath) {
  if (!filePath) return;
  await fs.rm(path.resolve(filePath), { force: true }).catch(() => {});
}
