import { describe, expect, it } from "vitest";
import {
  checkPasswordStrength,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/password";

describe("password hashing", () => {
  it("verifies a correct password and rejects a wrong one", async () => {
    const record = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("correct horse battery staple", record)).toBe(true);
    expect(await verifyPassword("correct horse battery stapl", record)).toBe(false);
  });

  it("salts, so the same password hashes differently each time", async () => {
    const a = await hashPassword("the same password");
    const b = await hashPassword("the same password");
    expect(a.hash).not.toBe(b.hash);
    expect(a.salt).not.toBe(b.salt);
  });

  it("does not throw on a malformed stored hash", async () => {
    expect(
      await verifyPassword("anything", { hash: "nonsense", salt: "zz" }),
    ).toBe(false);
  });

  it("rejects short and commonly guessed passwords", () => {
    expect(checkPasswordStrength("short").ok).toBe(false);
    expect(checkPasswordStrength("changeme please").ok).toBe(false);
    expect(checkPasswordStrength("a reasonable passphrase").ok).toBe(true);
  });
});
