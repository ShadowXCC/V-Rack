import "server-only";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { settings, users } from "@/db/schema";
import { recordAudit } from "./audit";
import { getAuth, type AuthContext } from "./session";

/**
 * Authorisation lives here, not in middleware.
 *
 * Middleware runs before the database is reachable in the edge runtime, so it
 * can only do a cheap cookie-presence redirect. Every page and every mutation
 * therefore re-checks for itself: `requireAdmin` on render, `adminAction` on
 * write. Missing one of these is a real hole, so there are exactly two
 * functions to remember.
 */

export async function isSetupComplete(): Promise<boolean> {
  const row = await db.select().from(settings).limit(1).get();
  if (row?.setupComplete) return true;
  // A settings row can exist before setup finishes; the real test is whether
  // an account exists to log into.
  const user = await db.select({ id: users.id }).from(users).limit(1).get();
  return Boolean(user);
}

/** Redirects to the login page (or the setup wizard) unless signed in. */
export async function requireAdmin(): Promise<AuthContext> {
  const auth = await getAuth();
  if (auth) return auth;

  if (!(await isSetupComplete())) redirect("/admin/setup");
  redirect("/admin/login");
}

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export function actionError(
  error: string,
  fieldErrors?: Record<string, string[]>,
): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}

interface AdminActionOptions<TInput, TOutput> {
  /** Audit action name, e.g. "rack.update". */
  name: string;
  targetType?: string;
  targetId?: (input: TInput, output: TOutput) => string | null | undefined;
  summary?: (input: TInput, output: TOutput) => string;
}

/**
 * Wraps a server action so it cannot run unauthenticated, cannot receive
 * unvalidated input, and always leaves an audit entry.
 *
 * Next verifies the request origin for server actions, so CSRF is handled by
 * the framework; what this adds is the session check and the zod boundary.
 */
export function adminAction<TSchema extends z.ZodType, TOutput>(
  schema: TSchema,
  handler: (
    input: z.output<TSchema>,
    ctx: AuthContext,
  ) => Promise<TOutput> | TOutput,
  options: AdminActionOptions<z.output<TSchema>, TOutput>,
): (input: unknown) => Promise<ActionResult<TOutput>> {
  return async (input: unknown): Promise<ActionResult<TOutput>> => {
    const auth = await getAuth();
    if (!auth) {
      return actionError("You are not signed in. Reload the page and log in again.");
    }

    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const { fieldErrors } = z.flattenError(parsed.error);
      return actionError(
        "Some fields need fixing.",
        fieldErrors as Record<string, string[]>,
      );
    }

    let output: TOutput;
    try {
      output = await handler(parsed.data, auth);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Something went wrong.";
      return actionError(message);
    }

    await recordAudit({
      userId: auth.user.id,
      action: options.name,
      targetType: options.targetType ?? null,
      targetId: options.targetId?.(parsed.data, output) ?? null,
      summary: options.summary?.(parsed.data, output) ?? null,
    });

    return { ok: true, data: output };
  };
}
