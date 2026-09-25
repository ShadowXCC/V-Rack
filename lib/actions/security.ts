"use server";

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
  hashRecoveryCode,
  totpUri,
  verifyTotp,
} from "@/lib/auth/totp";

/**
 * Account security: password, two-factor and sessions.
 */

function touch() {
  revalidatePath("/admin/security");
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
        recoveryCodes: codes.map(hashRecoveryCode),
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

// A recovery code is spent by `loginAction`, not from here. It stands in for the
// six-digit code at sign-in, which is before there is a session for
// `adminAction` to check — so an action in this file could never have redeemed
// one, however it was called.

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
