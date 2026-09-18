import { describe, expect, it } from "vitest";
import {
  base32Encode,
  generateTotp,
  totpStep,
  verifyTotp,
} from "@/lib/auth/totp";

/**
 * RFC 6238 publishes test vectors precisely so implementations can prove
 * themselves. Rolling our own TOTP is only defensible if it is checked against
 * them, so it is.
 */
describe("TOTP (RFC 6238)", () => {
  // The RFC's shared secret for SHA-1 is the ASCII string "12345678901234567890".
  const secret = base32Encode(Buffer.from("12345678901234567890", "ascii"));

  const vectors: [number, string][] = [
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"],
  ];

  it.each(vectors)("matches the published code at t=%i", (time, expected) => {
    const step = Math.floor(time / 30);
    expect(generateTotp(secret, step, 6, "sha1")).toBe(expected);
  });

  it("accepts a code from the neighbouring step, for clock drift", () => {
    const now = Date.now();
    const previous = generateTotp(secret, totpStep(now) - 1);
    expect(verifyTotp(secret, previous, { atMs: now }).valid).toBe(true);
  });

  it("rejects a code from too far in the past", () => {
    const now = Date.now();
    const old = generateTotp(secret, totpStep(now) - 5);
    expect(verifyTotp(secret, old, { atMs: now }).valid).toBe(false);
  });

  it("refuses to replay a code that has already been used", () => {
    const now = Date.now();
    const step = totpStep(now);
    const code = generateTotp(secret, step);

    const first = verifyTotp(secret, code, { atMs: now });
    expect(first.valid).toBe(true);

    // Same code, same 30-second window, but the step is now spent.
    const second = verifyTotp(secret, code, {
      atMs: now,
      lastUsedStep: first.step,
    });
    expect(second.valid).toBe(false);
  });

  it("rejects anything that is not six digits", () => {
    expect(verifyTotp(secret, "12345").valid).toBe(false);
    expect(verifyTotp(secret, "abcdef").valid).toBe(false);
    expect(verifyTotp(secret, "").valid).toBe(false);
  });
});
