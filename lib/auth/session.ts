import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users, type User } from "@/db/schema";
import { newId } from "@/lib/id";
import { TRUST_PROXY } from "@/lib/env";

export const SESSION_COOKIE = "vrack_session";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Sliding expiry: a session past its halfway point is extended on use. */
const REFRESH_AFTER_MS = SESSION_TTL_MS / 2;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  if (TRUST_PROXY) {
    const forwarded = h.get("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0]!.trim();
    const real = h.get("x-real-ip");
    if (real) return real.trim();
  }
  return null;
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const h = await headers();

  // Signing in is the natural moment to sweep: it is rare, it already writes to
  // this table, and it is the only event guaranteed to happen on an instance
  // nobody has set a cron job up for. Without this nothing ever called
  // `purgeExpiredSessions`, so dead rows accumulated for the life of the volume.
  await purgeExpiredSessions();

  await db.insert(sessions).values({
    id: newId(),
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
    ipAddress: await clientIp(),
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // Secure would break a plain-HTTP homelab install, which is the common
    // case; it is enabled automatically when the request arrived over HTTPS.
    secure: (h.get("x-forwarded-proto") ?? "").includes("https"),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export interface AuthContext {
  user: User;
  sessionId: string;
}

/**
 * Resolves the current session. Wrapped in React's `cache` so a page that
 * checks auth in its layout, its own body and three server actions still only
 * hits the database once per request.
 */
export const getAuth = cache(async (): Promise<AuthContext | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const row = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .get();

  if (!row) return null;

  if (row.session.expiresAt.getTime() < Date.now()) {
    await db.delete(sessions).where(eq(sessions.id, row.session.id));
    return null;
  }

  const age = Date.now() - row.session.lastSeenAt.getTime();
  if (age > 60_000) {
    const patch: { lastSeenAt: Date; expiresAt?: Date } = {
      lastSeenAt: new Date(),
    };
    if (row.session.expiresAt.getTime() - Date.now() < REFRESH_AFTER_MS) {
      patch.expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    }
    await db.update(sessions).set(patch).where(eq(sessions.id, row.session.id));
  }

  return { user: row.user, sessionId: row.session.id };
});

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
  store.delete(SESSION_COOKIE);
}

/** Used after a password change: every other device is signed out. */
export async function destroyOtherSessions(
  userId: string,
  keepSessionId: string,
): Promise<void> {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.userId, userId));

  for (const row of rows) {
    if (row.id !== keepSessionId) {
      await db.delete(sessions).where(eq(sessions.id, row.id));
    }
  }
}

export async function revokeSession(
  userId: string,
  sessionId: string,
): Promise<void> {
  await db
    .delete(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
}

export async function listSessions(userId: string) {
  return db
    .select()
    .from(sessions)
    .where(eq(sessions.userId, userId))
    .orderBy(sessions.lastSeenAt)
    .all();
}

export async function purgeExpiredSessions(): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
