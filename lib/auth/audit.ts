import "server-only";

import { desc } from "drizzle-orm";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { newId } from "@/lib/id";
import { clientIp } from "./session";

/**
 * Every administrative write is recorded. On a box exposed to the internet the
 * audit trail is often the only way to answer "did anything happen while I was
 * away", and it costs one insert.
 */
export async function recordAudit(entry: {
  userId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  summary?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: newId(),
      userId: entry.userId ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      summary: entry.summary ?? null,
      meta: entry.meta ?? null,
      ipAddress: await clientIp(),
    });
  } catch {
    // An audit failure must never take down the operation it was recording.
  }
}

export async function recentAudit(limit = 50) {
  return db
    .select()
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt))
    .limit(limit)
    .all();
}
