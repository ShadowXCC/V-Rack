import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { promisify } from "node:util";

// promisify picks the overload without options, so the signature is restated.
const scryptAsync = promisify(scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: ScryptOptions,
) => Promise<Buffer>;

/**
 * Password hashing with scrypt from node:crypto.
 *
 * No hashing dependency is pulled in on purpose. argon2 and bcrypt bindings are
 * both native modules that would have to build or ship prebuilds for every
 * platform a self-hoster might use; scrypt is memory-hard, in the standard
 * library, and available on every Node that can run the app at all.
 */

// 128 * N * r = 64MB of memory per hash, which is enough to make offline
// cracking expensive while staying comfortable on a Raspberry Pi.
const N = 32768;
const R = 8;
const P = 1;
const KEY_LEN = 64;
const MAXMEM = 128 * N * R * 2;

export interface PasswordRecord {
  hash: string;
  salt: string;
}

export async function hashPassword(password: string): Promise<PasswordRecord> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password.normalize("NFKC"), salt, KEY_LEN, {
    N,
    r: R,
    p: P,
    maxmem: MAXMEM,
  });

  return {
    hash: `scrypt$${N}$${R}$${P}$${derived.toString("hex")}`,
    salt: salt.toString("hex"),
  };
}

export async function verifyPassword(
  password: string,
  record: PasswordRecord,
): Promise<boolean> {
  const parts = record.hash.split("$");
  if (parts.length !== 5 || parts[0] !== "scrypt") return false;

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const expected = Buffer.from(parts[4]!, "hex");
  if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p)) {
    return false;
  }

  let derived: Buffer;
  try {
    derived = await scryptAsync(
      password.normalize("NFKC"),
      Buffer.from(record.salt, "hex"),
      expected.length,
      { N: n, r, p, maxmem: 128 * n * r * 2 },
    );
  } catch {
    return false;
  }

  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export interface PasswordCheck {
  ok: boolean;
  problems: string[];
}

/**
 * Deliberately simple rules. Length does the real work, and rejecting a strong
 * passphrase because it lacks a digit trains people into worse passwords.
 */
export function checkPasswordStrength(password: string): PasswordCheck {
  const problems: string[] = [];
  if (password.length < 12) {
    problems.push("Use at least 12 characters.");
  }
  if (password.length > 200) {
    problems.push("Keep it under 200 characters.");
  }
  if (/^\s|\s$/.test(password)) {
    problems.push("Remove the leading or trailing whitespace.");
  }
  const common = [
    "password",
    "12345678",
    "qwertyui",
    "letmein",
    "changeme",
    "homelab",
    "admin123",
  ];
  const lowered = password.toLowerCase();
  if (common.some((c) => lowered.includes(c))) {
    problems.push("That contains a very commonly guessed string.");
  }
  return { ok: problems.length === 0, problems };
}
