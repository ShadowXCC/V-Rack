"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { recordAudit } from "@/lib/auth/audit";
import {
  checkPasswordStrength,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/password";
import { consumeAttempt, lockoutFor, resetAttempts } from "@/lib/auth/rateLimit";
import { clientIp, createSession, destroySession } from "@/lib/auth/session";
import { matchRecoveryCode, verifyTotp } from "@/lib/auth/totp";
import { isSetupComplete } from "@/lib/auth/guard";
import { seedDemoLab } from "@/lib/demo/seed";
import { newId } from "@/lib/id";
import { getSettings, updateSettings } from "@/lib/settings";
import { PROJECT_REPO_URL } from "@/lib/env";

/**
 * Sign-in and first-run setup.
 *
 * These are the only two actions that run without an existing session, so each
 * one re-derives for itself whether it is allowed to run at all rather than
 * trusting the page that rendered the form.
 */

export interface AuthState {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  ok?: boolean;
}

const setupSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, "At least 3 characters.")
      .max(60)
      .regex(/^[a-zA-Z0-9._-]+$/, "Letters, digits, dot, dash and underscore only."),
    password: z.string().min(1, "Choose a password."),
    confirm: z.string().min(1, "Repeat the password."),
    siteTitle: z.string().trim().min(1, "Give the site a name.").max(80),
    ownerName: z.string().trim().max(80).optional(),
    seedDemo: z.boolean(),
  })
  .refine((data) => data.password === data.confirm, {
    message: "The two passwords do not match.",
    path: ["confirm"],
  });

export async function setupAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  // Setup is a one-time door. Once an account exists it is closed for good,
  // regardless of how the request got here.
  if (await isSetupComplete()) {
    return { error: "This instance has already been set up." };
  }

  const parsed = setupSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
    siteTitle: formData.get("siteTitle"),
    ownerName: formData.get("ownerName") ?? "",
    seedDemo: formData.get("seedDemo") === "on",
  });

  if (!parsed.success) {
    const { fieldErrors } = z.flattenError(parsed.error);
    return { error: "Some fields need fixing.", fieldErrors };
  }

  const strength = checkPasswordStrength(parsed.data.password);
  if (!strength.ok) {
    return {
      error: "That password is too weak.",
      fieldErrors: { password: strength.problems },
    };
  }

  const { hash, salt } = await hashPassword(parsed.data.password);
  const userId = newId();

  await db.insert(users).values({
    id: userId,
    username: parsed.data.username,
    passwordHash: hash,
    passwordSalt: salt,
  });

  await getSettings();
  await updateSettings({
    siteTitle: parsed.data.siteTitle,
    ownerName: parsed.data.ownerName ?? "",
    projectUrl: PROJECT_REPO_URL,
    setupComplete: true,
  });

  if (parsed.data.seedDemo) {
    await seedDemoLab();
  }

  await createSession(userId);
  await recordAudit({
    userId,
    action: "setup.complete",
    summary: `Instance set up as ${parsed.data.username}`,
  });

  return { ok: true };
}

const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter your username."),
  password: z.string().min(1, "Enter your password."),
  token: z.string().trim().optional(),
  /** Stands in for `token` when the authenticator is lost. */
  recoveryCode: z.string().trim().max(32).optional(),
});

export async function loginAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
    token: formData.get("token") ?? "",
    recoveryCode: formData.get("recoveryCode") ?? "",
  });

  if (!parsed.success) {
    const { fieldErrors } = z.flattenError(parsed.error);
    return { error: "Fill in both fields.", fieldErrors };
  }

  const ip = (await clientIp()) ?? "local";
  const limit = consumeAttempt(`login:${ip}`);
  if (!limit.allowed) {
    return {
      error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minute(s).`,
    };
  }

  const user = await db
    .select()
    .from(users)
    .where(eq(users.username, parsed.data.username))
    .get();

  // The same message for an unknown user and a wrong password, so the form
  // cannot be used to work out which usernames exist.
  const rejection: AuthState = { error: "Wrong username or password." };

  if (!user) {
    // Still spend the time hashing, so a missing user is not detectably faster.
    await hashPassword(parsed.data.password);
    return rejection;
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    return {
      error: `This account is locked for another ${minutes} minute(s) after repeated failures.`,
    };
  }

  const valid = await verifyPassword(parsed.data.password, {
    hash: user.passwordHash,
    salt: user.passwordSalt,
  });

  if (!valid) {
    const failed = user.failedAttempts + 1;
    const lockMs = lockoutFor(failed);
    await db
      .update(users)
      .set({
        failedAttempts: failed,
        lockedUntil: lockMs ? new Date(Date.now() + lockMs) : null,
      })
      .where(eq(users.id, user.id));

    await recordAudit({
      userId: user.id,
      action: "login.failed",
      summary: `Failed sign-in attempt ${failed}`,
    });
    return rejection;
  }

  if (user.totpEnabled && user.totpSecret) {
    // A wrong second factor counts towards the same lockout as a wrong
    // password, so trying codes is no cheaper than trying passwords.
    const secondFactorFailed = async (action: string, summary: string) => {
      await db
        .update(users)
        .set({ failedAttempts: user.failedAttempts + 1 })
        .where(eq(users.id, user.id));
      await recordAudit({ userId: user.id, action, summary });
    };

    if (parsed.data.recoveryCode) {
      const stored = user.recoveryCodes ?? [];
      const index = matchRecoveryCode(stored, parsed.data.recoveryCode);

      if (index === -1) {
        await secondFactorFailed(
          "login.recovery_failed",
          "Invalid recovery code",
        );
        return { error: "That recovery code is not valid." };
      }

      // Spent before the session exists, so a replay of the same request finds
      // nothing left to spend.
      const remaining = stored.filter((_, i) => i !== index);
      await db
        .update(users)
        .set({ recoveryCodes: remaining })
        .where(eq(users.id, user.id));
      await recordAudit({
        userId: user.id,
        action: "login.recovery_used",
        summary: `Recovery code used, ${remaining.length} left`,
      });
    } else if (!parsed.data.token) {
      return { error: "Enter the six-digit code from your authenticator." };
    } else {
      const result = verifyTotp(user.totpSecret, parsed.data.token, {
        lastUsedStep: user.totpLastStep,
      });
      if (!result.valid) {
        await secondFactorFailed(
          "login.totp_failed",
          "Incorrect two-factor code",
        );
        return { error: "That code is not right, or it has already been used." };
      }
      await db
        .update(users)
        .set({ totpLastStep: result.step })
        .where(eq(users.id, user.id));
    }
  }

  await db
    .update(users)
    .set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() })
    .where(eq(users.id, user.id));

  resetAttempts(`login:${ip}`);
  await createSession(user.id);
  await recordAudit({ userId: user.id, action: "login.success" });

  return { ok: true };
}

export async function logoutAction(): Promise<never> {
  await destroySession();
  redirect("/");
}
