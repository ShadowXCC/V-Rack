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

/**
 * Messages keyed by their full path, e.g. `specs.cpu.cores`.
 *
 * `z.flattenError` keeps only the first segment, so every problem inside a
 * nested object landed under one key — `specs` — that no field could claim.
 * Top-level keys come out the same either way.
 */
function fieldErrorsOf(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const messages = (out[issue.path.map(String).join(".")] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  return out;
}

const NUMERIC = new Set(["number", "int", "bigint"]);

/**
 * Plain wording for zod's defaults, which read like a type checker
 * ("Invalid input: expected int, received number"). A message set on the
 * schema itself still wins; anything not covered keeps zod's.
 */
const friendlyIssue: z.core.$ZodErrorMap = (issue) => {
  switch (issue.code) {
    case "invalid_type":
      if (issue.expected === "int") return "Must be a whole number.";
      if (issue.input === undefined) return "Required.";
      if (NUMERIC.has(issue.expected)) return "Must be a number.";
      return undefined;
    case "too_small": {
      const min = String(issue.minimum);
      if (NUMERIC.has(issue.origin)) {
        return issue.inclusive
          ? `Must be ${min} or more.`
          : `Must be greater than ${min}.`;
      }
      if (issue.origin === "string") {
        return issue.minimum === 1 ? "Required." : `At least ${min} characters.`;
      }
      if (issue.origin === "array") return `Add at least ${min}.`;
      return undefined;
    }
    case "too_big": {
      const max = String(issue.maximum);
      if (NUMERIC.has(issue.origin)) {
        return issue.inclusive ? `Must be ${max} or less.` : `Must be less than ${max}.`;
      }
      if (issue.origin === "string") return `${max} characters at most.`;
      if (issue.origin === "array") return `No more than ${max}.`;
      return undefined;
    }
    case "invalid_value":
      return "Pick one of the options.";
    default:
      return undefined;
  }
};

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

    const parsed = schema.safeParse(input, { error: friendlyIssue });
    if (!parsed.success) {
      return actionError("Some fields need fixing.", fieldErrorsOf(parsed.error));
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
