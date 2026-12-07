import { DatabaseSync } from "node:sqlite";
import fs, { readFileSync } from "node:fs";
import path from "node:path";
import { config } from "../lib/config.js";

fs.mkdirSync(path.dirname(config.database), { recursive: true });
export const db = new DatabaseSync(config.database);
db.exec(readFileSync(new URL("./migrations/001_initial.sql", import.meta.url), "utf8"));
