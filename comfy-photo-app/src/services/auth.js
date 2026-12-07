import { createHmac, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "../db/database.js";
import { defaultStore as supabase } from "../db/supabase-store.js";
import { config } from "../lib/config.js";

const scrypt = promisify(scryptCb);
const cookieName = "photo_session";
const hash = (value) => createHmac("sha256", config.secret).update(value).digest("hex");

export function cookieValue(header = "") {
  return Object.fromEntries(String(header || "").split(";").map((part) => part.trim().split(/=(.*)/s)).filter(([key, value]) => key && value))[cookieName];
}

export async function register(email, password) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(cleanEmail) || cleanEmail.length > 254) throw new Error("Enter a valid email address.");
  if (password.length < 8 || password.length > 200) throw new Error("Use a password between 8 and 200 characters.");
  if (supabase.configured()) {
    const remote = await supabase.authSignup(cleanEmail, password);
    if (!remote.ok) throw new Error(remote.data?.msg || remote.data?.error_description || "Sign up failed.");
    return {
      id: remote.data.user?.id || remote.data.id,
      email: remote.data.user?.email || cleanEmail,
      accessToken: remote.data.access_token || "",
    };
  }
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  const id = randomUUID();
  db.prepare("INSERT INTO users (id,email,password_hash) VALUES (?,?,?)").run(id, cleanEmail, `${salt}:${derived.toString("hex")}`);
  return { id, email: cleanEmail };
}

export async function authenticate(email, password) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (supabase.configured()) {
    const remote = await supabase.authSignin(cleanEmail, password);
    if (!remote.ok || !remote.data?.access_token) return null;
    return {
      id: remote.data.user?.id,
      email: remote.data.user?.email || cleanEmail,
      accessToken: remote.data.access_token,
    };
  }
  const user = db.prepare("SELECT id,email,password_hash FROM users WHERE email=?").get(cleanEmail);
  if (!user) return null;
  const [salt, savedHex] = user.password_hash.split(":");
  const actual = await scrypt(password, salt, 64);
  const saved = Buffer.from(savedHex, "hex");
  return saved.length === actual.length && timingSafeEqual(saved, actual) ? { id: user.id, email: user.email } : null;
}

export function createSession(userId, accessToken = "") {
  if (accessToken) {
    return `${cookieName}=${accessToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`;
  }
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").run(hash(token), userId, Date.now() + 30 * 86400000);
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
}

export async function currentUser(cookieHeader) {
  const token = cookieValue(cookieHeader);
  if (!token) return null;
  if (supabase.configured() && token.split(".").length === 3) {
    const remote = await supabase.authGetUser(token);
    if (remote.ok && remote.data?.id) return { id: remote.data.id, email: remote.data.email, accessToken: token };
  }
  const row = db.prepare("SELECT users.id,users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?").get(hash(token), Date.now());
  return row || null;
}

export function clearSession(cookieHeader) {
  const token = cookieValue(cookieHeader);
  if (token && token.split(".").length !== 3) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(hash(token));
  return `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
