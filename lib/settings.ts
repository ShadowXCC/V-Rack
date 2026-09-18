import "server-only";

import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings, type Settings } from "@/db/schema";
import { DEFAULT_PUBLIC_POLICY, publicPolicySchema } from "@/lib/lab/policy";
import { PROJECT_REPO_URL } from "@/lib/env";
import type { LabSettings } from "@/lib/lab/types";

const SETTINGS_ID = 1;

/**
 * Reads the settings singleton, creating it on first run so no code path ever
 * has to cope with settings being absent.
 */
export const getSettings = cache(async (): Promise<LabSettings> => {
  const row = await db
    .select()
    .from(settings)
    .where(eq(settings.id, SETTINGS_ID))
    .get();

  if (row) return stripInternal(row);

  const created = await db
    .insert(settings)
    .values({
      id: SETTINGS_ID,
      projectUrl: PROJECT_REPO_URL,
      publicPolicy: DEFAULT_PUBLIC_POLICY,
    })
    .returning()
    .get();

  return stripInternal(created);
});

function stripInternal(row: Settings): LabSettings {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = row;
  return {
    ...rest,
    // A policy written by an older version may be missing newer keys; parsing
    // fills them with their defaults rather than treating them as "show".
    publicPolicy: publicPolicySchema.parse(rest.publicPolicy ?? {}),
  };
}

export async function updateSettings(
  patch: Partial<Omit<Settings, "id" | "createdAt" | "updatedAt">>,
): Promise<void> {
  await getSettings();
  await db
    .update(settings)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(settings.id, SETTINGS_ID));
}
