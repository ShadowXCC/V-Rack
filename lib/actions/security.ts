"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import QRCode from "qrcode";
import { db } from "@/db";
import { users } from "@/db/schema";
import { adminAction } from "@/lib/auth/guard";
import {
  checkPasswordStrength,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/password";
import { destroyOtherSessions, revokeSession } from "@/lib/auth/session";
import {
  generateRecoveryCodes,
  generateTotpSecret,
  totpUri,
  verifyTotp,
} from "@/lib/auth/totp";

/**
 * Account security: password, two-factor and sessions.
 */

function touch() {
  revalidatePath("/admin/security");
}

function hashCode(code: string): string {
  return createHash("sha256")
    .update(code.replace(/[\s-]/g, "").toUpperCase())
    .digest("hex");
}

export const changePassword = adminAction(
  z.object({
    current: z.string().min(1, "Enter your current password."),
    next: z.string().min(1, "Choose a new password."),
    confirm: z.string().min(1, "Repeat the new password."),
    signOutOthers: z.boolean().default(true),
  }),
  async (input, ctx) => {
    if (input.next !== input.confirm) {
      throw new Error("The two new passwords do not match.");
    }

    const valid = await verifyPassword(input.current, {
      hash: ctx.user.passwordHash,
      salt: ctx.user.passwordSalt,
    });
    if (!valid) throw new Error("That is not your current password.");

    const strength = checkPasswordStrength(input.next);
    if (!strength.ok) throw new Error(strength.problems.join(" "));

    const { hash, salt } = await hashPassword(input.next);
    await db
      .update(users)
      .set({ passwordHash: hash, passwordSalt: salt, updatedAt: new Date() })
      .where(eq(users.id, ctx.user.id));

    // A password change is exactly when someone wants every other device
    // signed out, so it defaults to doing that.
    if (input.signOutOthers) {
      await destroyOtherSessions(ctx.user.id, ctx.sessionId);
    }

    touch();
    return { ok: true };
  },
  { name: "security.password", summary: () => "Changed the account password" },
);

/**
 * Starts two-factor enrolment.
 *
 * The secret is stored immediately but `totpEnabled` stays false until a code
 * is confirmed, so a half-finished setup can never lock the hoster out.
 */
export const beginTotpSetup = adminAction(
  z.object({}),
  async (_input, ctx) => {
    const secret = generateTotpSecret();
    await db
      .update(users)
      .set({ totpSecret: secret, totpEnabled: false })
      .where(eq(users.id, ctx.user.id));

    const uri = totpUri(secret, ctx.user.username);
    const qr = await QRCode.toDataURL(uri, {
      margin: 1,
      width: 220,
      color: { dark: "#000000", light: "#ffffff" },
    });

    return { secret, uri, qr };
  },
  { name: "security.totp_begin", summary: () => "Started two-factor setup" },
);

export const confirmTotpSetup = adminAction(
  z.object({ token: z.string().trim().min(6).max(6) }),
  async (input, ctx) => {
    if (!ctx.user.totpSecret) {
      throw new Error("Start the setup again — there is no pending secret.");
    }

    const result = verifyTotp(ctx.user.totpSecret, input.token);
    if (!result.valid) {
      throw new Error("That code is not right. Check your device's clock.");
    }

    const codes = generateRecoveryCodes();
    await db
      .update(users)
      .set({
        totpEnabled: true,
        totpLastStep: result.step,
        recoveryCodes: codes.map(hashCode),
      })
      .where(eq(users.id, ctx.user.id));

    touch();
    // Returned once and never again — only hashes are stored.
    return { recoveryCodes: codes };
  },
  { name: "security.totp_enable", summary: () => "Enabled two-factor" },
);

export const disableTotp = adminAction(
  z.object({ password: z.string().min(1, "Confirm with your password.") }),
  async (input, ctx) => {
    const valid = await verifyPassword(input.password, {
      hash: ctx.user.passwordHash,
      salt: ctx.user.passwordSalt,
    });
    if (!valid) throw new Error("That password is not right.");

    await db
      .update(users)
      .set({
        totpEnabled: false,
        totpSecret: null,
        totpLastStep: null,
        recoveryCodes: [],
      })
      .where(eq(users.id, ctx.user.id));

    touch();
    return { ok: true };
  },
  { name: "security.totp_disable", summary: () => "Disabled two-factor" },
);

export const useRecoveryCode = adminAction(
  z.object({ code: z.string().trim().min(4).max(32) }),
  async (input, ctx) => {
    const stored = ctx.user.recoveryCodes ?? [];
    const candidate = hashCode(input.code);

    const index = stored.findIndex((entry) => {
      const a = Buffer.from(entry);
      const b = Buffer.from(candidate);
      return a.length === b.length && timingSafeEqual(a, b);
    });
    if (index === -1) throw new Error("That recovery code is not valid.");

    // Single use.
    const remaining = stored.filter((_, i) => i !== index);
    await db
      .update(users)
      .set({ recoveryCodes: remaining })
      .where(eq(users.id, ctx.user.id));

    touch();
    return { remaining: remaining.length };
  },
  { name: "security.recovery_used" },
);

export const signOutSession = adminAction(
  z.object({ sessionId: z.string() }),
  async (input, ctx) => {
    await revokeSession(ctx.user.id, input.sessionId);
    touch();
    return { ok: true };
  },
  { name: "security.session_revoke", summary: () => "Revoked a session" },
);

export const signOutEverywhereElse = adminAction(
  z.object({ confirm: z.literal(true) }),
  async (_input, ctx) => {
    await destroyOtherSessions(ctx.user.id, ctx.sessionId);
    touch();
    return { ok: true };
  },
  {
    name: "security.sessions_revoke_all",
    summary: () => "Signed out every other device",
  },
);
