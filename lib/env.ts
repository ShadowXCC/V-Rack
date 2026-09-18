import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Runtime configuration.
 *
 * V-Rack is meant to run with no environment setup at all: `docker run` with a
 * volume, or `npm start` in a clone. Everything below has a working default and
 * the session secret generates itself on first boot, so nothing here is a
 * prerequisite for getting the app up.
 */

export const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
export const DB_PATH = path.join(DATA_DIR, "vrack.db");
const SECRET_PATH = path.join(DATA_DIR, "session-secret");

export const BASE_PATH = process.env.VRACK_BASE_PATH || "";

/** Trust X-Forwarded-For when running behind a reverse proxy. */
export const TRUST_PROXY = process.env.TRUST_PROXY === "true";

export const PROJECT_REPO_URL = "https://github.com/ShadowXCC/V-Rack";

export function ensureDataDir(): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(UPLOADS_DIR)) mkdirSync(UPLOADS_DIR, { recursive: true });
}

let cachedSecret: string | null = null;

/**
 * The key used to sign session cookies. An operator can pin it via
 * SESSION_SECRET (useful when running several replicas off one database);
 * otherwise it is generated once and kept beside the database so sessions
 * survive restarts without anyone having to configure anything.
 */
export function sessionSecret(): string {
  if (cachedSecret) return cachedSecret;

  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 32) {
    cachedSecret = fromEnv;
    return cachedSecret;
  }

  ensureDataDir();
  if (existsSync(SECRET_PATH)) {
    cachedSecret = readFileSync(SECRET_PATH, "utf8").trim();
    if (cachedSecret.length >= 32) return cachedSecret;
  }

  cachedSecret = randomBytes(48).toString("base64url");
  writeFileSync(SECRET_PATH, cachedSecret, { mode: 0o600 });
  return cachedSecret;
}
