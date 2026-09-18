import "server-only";

import { applyLabFile } from "@/lib/lab/applyLabFile";
import { parseLabFile } from "@/lib/lab/labFile";
import { getSettings, updateSettings } from "@/lib/settings";
import { buildDemoLab } from "./demoLab";

/**
 * Seeds the demo lab.
 *
 * It goes through `parseLabFile` and `applyLabFile` rather than inserting rows
 * directly, so a fresh install exercises the same validation and restore path
 * that a user's own import will take. If the demo seeds cleanly, import works.
 */
export async function seedDemoLab(): Promise<void> {
  const parsed = parseLabFile(buildDemoLab());
  if (!parsed.ok || !parsed.file) {
    throw new Error(
      `Demo lab failed validation: ${parsed.error} ${parsed.issues?.join("; ") ?? ""}`,
    );
  }

  await applyLabFile(parsed.file, { applySettings: false });
  await updateSettings({ demoSeeded: true });
}

/** True when the lab still holds the untouched demo content. */
export async function isDemoSeeded(): Promise<boolean> {
  const settings = await getSettings();
  return settings.demoSeeded;
}
