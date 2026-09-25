import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * RFC 6238 TOTP, implemented directly against the spec.
 *
 * This is about forty lines of HMAC and a counter; pulling in a dependency for
 * it would mean shipping (and trusting) a package to do what node:crypto
 * already does. The RFC's own test vectors are asserted in the unit tests.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Accept the neighbouring steps so a slightly wrong clock still works. */
export const TOTP_WINDOW = 1;

export function generateTotpSecret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.replace(/=+$/, "").replace(/\s/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) throw new Error("Invalid base32 character in TOTP secret");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** The counter value for a moment in time. */
export function totpStep(atMs: number = Date.now()): number {
  return Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
}

export function generateTotp(
  secret: string,
  step: number = totpStep(),
  digits: number = TOTP_DIGITS,
  algorithm: "sha1" | "sha256" | "sha512" = "sha1",
): string {
  const key = base32Decode(secret);

  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));

  const digest = createHmac(algorithm, key).update(counter).digest();

  // Dynamic truncation, RFC 4226 section 5.4.
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);

  return (binary % 10 ** digits).toString().padStart(digits, "0");
}

export interface TotpVerification {
  valid: boolean;
  /** The step the code matched, stored to stop the same code being replayed. */
  step: number | null;
}

export function verifyTotp(
  secret: string,
  token: string,
  options: { atMs?: number; lastUsedStep?: number | null } = {},
): TotpVerification {
  const cleaned = token.replace(/\s/g, "");
  if (!/^\d{6}$/.test(cleaned)) return { valid: false, step: null };

  const current = totpStep(options.atMs ?? Date.now());

  for (let drift = -TOTP_WINDOW; drift <= TOTP_WINDOW; drift++) {
    const step = current + drift;

    // A code is single-use: once a step has been accepted, replaying it inside
    // its 90-second validity window must fail.
    if (options.lastUsedStep != null && step <= options.lastUsedStep) continue;

    const expected = Buffer.from(generateTotp(secret, step));
    const provided = Buffer.from(cleaned);
    if (
      expected.length === provided.length &&
      timingSafeEqual(expected, provided)
    ) {
      return { valid: true, step };
    }
  }

  return { valid: false, step: null };
}

/** The otpauth:// URI an authenticator app scans. */
export function totpUri(
  secret: string,
  account: string,
  issuer = "V-Rack",
): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/**
 * One-time recovery codes for when the authenticator is lost. Stored hashed,
 * shown to the hoster exactly once.
 */
export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const raw = randomBytes(5).toString("hex").toUpperCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

/**
 * How a code is stored. Spacing and case are thrown away first, so a code read
 * off paper matches however it was typed.
 */
export function hashRecoveryCode(code: string): string {
  return createHash("sha256")
    .update(code.replace(/[\s-]/g, "").toUpperCase())
    .digest("hex");
}

/**
 * The index of the stored code this one matches, or -1.
 *
 * Lives here rather than with the account settings because signing in needs it
 * too: a recovery code is spent *before* there is a session, so the check
 * cannot sit behind `adminAction`.
 */
export function matchRecoveryCode(stored: string[], code: string): number {
  const candidate = Buffer.from(hashRecoveryCode(code));

  return stored.findIndex((entry) => {
    const a = Buffer.from(entry);
    return a.length === candidate.length && timingSafeEqual(a, candidate);
  });
}
