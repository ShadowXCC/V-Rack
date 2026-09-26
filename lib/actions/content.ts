"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { pages, snapshots } from "@/db/schema";
import { adminAction } from "@/lib/auth/guard";
import { applyLabFile, summarizeContent } from "@/lib/lab/applyLabFile";
import { parseLabFile, serializeLab, labContentSchema } from "@/lib/lab/labFile";
import { loadLab } from "@/lib/lab/query";
import { publicPolicySchema } from "@/lib/lab/policy";
import { listMedia, readMedia } from "@/lib/media/store";
import { seedDemoLab } from "@/lib/demo/seed";
import { newId, slugify } from "@/lib/id";
import { getSettings, updateSettings } from "@/lib/settings";

/**
 * Write-ups, history eras, settings and the import/export paths.
 */

function touch() {
  revalidatePath("/", "layout");
}

/* -------------------------------------------------------------------------- */
/* Write-ups                                                                  */
/* -------------------------------------------------------------------------- */

export const savePage = adminAction(
  z.object({
    id: z.string().optional(),
    slug: z.string().trim().max(60).optional(),
    title: z.string().trim().min(1, "Give the page a title.").max(120),
    summary: z.string().trim().max(300).default(""),
    bodyMarkdown: z.string().max(200000).default(""),
    isPublic: z.boolean(),
    showInNav: z.boolean(),
  }),
  async (input) => {
    const id = input.id ?? newId();
    const slug = slugify(input.slug || input.title);

    // Slugs are the public URL, so a collision has to be caught rather than
    // silently overwriting somebody else's page.
    const clash = await db.select().from(pages).where(eq(pages.slug, slug)).get();
    if (clash && clash.id !== id) {
      throw new Error(`Another page already uses the address "${slug}".`);
    }

    const values = {
      slug,
      title: input.title,
      summary: input.summary,
      bodyMarkdown: input.bodyMarkdown,
      isPublic: input.isPublic,
      showInNav: input.showInNav,
      updatedAt: new Date(),
    };

    if (input.id) {
      await db.update(pages).set(values).where(eq(pages.id, input.id));
    } else {
      const count = (await db.select().from(pages).all()).length;
      await db.insert(pages).values({ ...values, id, sortOrder: count });
    }

    touch();
    return { id, slug };
  },
  {
    name: "page.save",
    targetType: "page",
    targetId: (_i, out) => out.id,
    summary: (i) => `Saved write-up "${i.title}"`,
  },
);

export const deletePage = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    await db.delete(pages).where(eq(pages.id, input.id));
    touch();
    return { id: input.id };
  },
  { name: "page.delete", targetType: "page", targetId: (i) => i.id },
);

/* -------------------------------------------------------------------------- */
/* History eras                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Captures the lab as it stands into a new era.
 */
export const captureEra = adminAction(
  z.object({
    label: z.string().trim().min(1, "Name this era.").max(120),
    occurredAt: z.string(),
    summaryMarkdown: z.string().max(200000).default(""),
    isPublic: z.boolean().default(true),
  }),
  async (input) => {
    const lab = await loadLab();
    const file = serializeLab(lab, { includeSettings: false });

    const id = newId();
    await db.insert(snapshots).values({
      id,
      label: input.label,
      occurredAt: new Date(input.occurredAt),
      summaryMarkdown: input.summaryMarkdown,
      payload: file,
      isPublic: input.isPublic,
    });

    touch();
    return { id };
  },
  {
    name: "era.capture",
    targetType: "snapshot",
    targetId: (_i, out) => out.id,
    summary: (i) => `Captured era "${i.label}"`,
  },
);

/**
 * Updates an era.
 *
 * Both the description and the captured hardware are editable — eras can be
 * backdated and rewritten, so a lab that predates V-Rack can still have its
 * history written down honestly.
 */
export const updateEra = adminAction(
  z.object({
    id: z.string(),
    label: z.string().trim().min(1).max(120),
    occurredAt: z.string(),
    summaryMarkdown: z.string().max(200000).default(""),
    isPublic: z.boolean(),
    /** Optional replacement payload, for rewriting what the era contained. */
    payload: z.unknown().optional(),
  }),
  async (input) => {
    const values: Record<string, unknown> = {
      label: input.label,
      occurredAt: new Date(input.occurredAt),
      summaryMarkdown: input.summaryMarkdown,
      isPublic: input.isPublic,
      updatedAt: new Date(),
    };

    if (input.payload !== undefined) {
      const parsed = labContentSchema.safeParse(
        (input.payload as { lab?: unknown })?.lab ?? input.payload,
      );
      if (!parsed.success) {
        throw new Error("That replacement snapshot is not a valid lab.");
      }
      values.payload = { version: 1, lab: parsed.data };
    }

    await db.update(snapshots).set(values).where(eq(snapshots.id, input.id));
    touch();
    return { id: input.id };
  },
  {
    name: "era.update",
    targetType: "snapshot",
    targetId: (i) => i.id,
    summary: (i) => `Edited era "${i.label}"`,
  },
);

export const deleteEra = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    await db.delete(snapshots).where(eq(snapshots.id, input.id));
    touch();
    return { id: input.id };
  },
  { name: "era.delete", targetType: "snapshot", targetId: (i) => i.id },
);

/**
 * Replaces the live lab with an era's contents.
 *
 * The current state is captured first, so restoring is never destructive —
 * there is always a way back.
 */
export const restoreEra = adminAction(
  z.object({ id: z.string(), backupLabel: z.string().max(120).optional() }),
  async (input) => {
    const era = await db
      .select()
      .from(snapshots)
      .where(eq(snapshots.id, input.id))
      .get();
    if (!era) throw new Error("That era no longer exists.");

    const current = await loadLab();
    await db.insert(snapshots).values({
      id: newId(),
      label: input.backupLabel || `Before restoring "${era.label}"`,
      occurredAt: new Date(),
      summaryMarkdown:
        "Captured automatically before an era was restored over the live lab.",
      payload: serializeLab(current, { includeSettings: false }),
      isPublic: false,
    });

    const parsed = parseLabFile(era.payload);
    if (!parsed.ok || !parsed.file) {
      throw new Error(parsed.error ?? "That era's data will not load.");
    }

    await applyLabFile(parsed.file, { applySettings: false, keepPages: true });
    touch();
    return { id: era.id };
  },
  {
    name: "era.restore",
    targetType: "snapshot",
    targetId: (i) => i.id,
    summary: () => "Restored an era over the live lab",
  },
);

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

export const saveSettings = adminAction(
  z.object({
    siteTitle: z.string().trim().min(1, "The site needs a name.").max(80),
    ownerName: z.string().trim().max(80).default(""),
    tagline: z.string().trim().max(160).default(""),
    ownerUrl: z.string().trim().max(300).default(""),
    defaultTheme: z.enum(["dark", "light"]),
    kioskEnabled: z.boolean(),
    kioskDwellMs: z.number().int().min(1000).max(120000),
    /** 0 means the tour only ever starts by hand. */
    kioskIdleMs: z.number().int().min(0).max(3_600_000),
    topologyExportEnabled: z.boolean(),
    energyCostPerKwh: z.number().min(0).max(100),
    currency: z.string().trim().min(3).max(3),
  }),
  async (input) => {
    await updateSettings(input);
    touch();
    return { ok: true };
  },
  { name: "settings.save", summary: () => "Updated site settings" },
);

export const saveVisibility = adminAction(
  z.object({ policy: publicPolicySchema }),
  async (input) => {
    await updateSettings({ publicPolicy: input.policy });
    touch();
    return { ok: true };
  },
  { name: "settings.visibility", summary: () => "Changed public visibility" },
);

/* -------------------------------------------------------------------------- */
/* Import, export and the demo lab                                            */
/* -------------------------------------------------------------------------- */

/**
 * What a file would do, before it does it.
 *
 * `summarizeContent` was written for exactly this — its doc comment describes
 * "the import screen's 'this will replace X with Y' summary" — and had no
 * callers, so the screen replaced the whole lab on a single click with no idea
 * what was in the file. Read-only: nothing here writes.
 */
export const previewLab = adminAction(
  z.object({ json: z.string().max(20_000_000) }),
  async (input) => {
    let raw: unknown;
    try {
      raw = JSON.parse(input.json);
    } catch {
      throw new Error("That file is not valid JSON.");
    }

    const parsed = parseLabFile(raw);
    if (!parsed.ok || !parsed.file) {
      throw new Error(
        [parsed.error, ...(parsed.issues ?? [])].filter(Boolean).join(" — "),
      );
    }

    const current = await loadLab();
    const pageRows = await db.select().from(pages).all();

    return {
      incoming: summarizeContent(parsed.file.lab),
      /** What is there now, so the summary can say "X with Y". */
      existing: {
        zones: current.zones.length,
        racks: current.racks.length,
        devices: current.racks.reduce((n, r) => n + r.devices.length, 0) +
          current.looseDevices.length,
        pages: pageRows.length,
      },
      images: parsed.file.lab.media.filter((m) => m.data).length,
      hasSettings: parsed.file.settings != null,
      exportedAt: parsed.file.exportedAt,
    };
  },
  { name: "lab.preview", summary: () => "Previewed a backup before importing" },
);

export const importLab = adminAction(
  z.object({
    json: z.string().max(20_000_000),
    applySettings: z.boolean().default(false),
  }),
  async (input) => {
    let raw: unknown;
    try {
      raw = JSON.parse(input.json);
    } catch {
      throw new Error("That file is not valid JSON.");
    }

    const parsed = parseLabFile(raw);
    if (!parsed.ok || !parsed.file) {
      throw new Error(
        [parsed.error, ...(parsed.issues ?? [])].filter(Boolean).join(" — "),
      );
    }

    // The lab about to be replaced is kept as a hidden era, so an import can
    // always be undone.
    const current = await loadLab();
    await db.insert(snapshots).values({
      id: newId(),
      label: `Before import, ${new Date().toLocaleDateString()}`,
      occurredAt: new Date(),
      summaryMarkdown: "Captured automatically before a lab file was imported.",
      payload: serializeLab(current, { includeSettings: false }),
      isPublic: false,
    });

    const result = await applyLabFile(parsed.file, {
      applySettings: input.applySettings,
    });
    await updateSettings({ demoSeeded: false });
    touch();
    return result;
  },
  {
    name: "lab.import",
    summary: (_i, out) => `Imported ${out.devices} devices into the lab`,
  },
);

export const loadDemoLab = adminAction(
  z.object({ confirm: z.literal(true) }),
  async () => {
    await seedDemoLab();
    touch();
    return { ok: true };
  },
  { name: "lab.demo", summary: () => "Loaded the demo lab" },
);

/**
 * Wipes every rack, device and cable. Write-ups are kept — they are the
 * hoster's own words, and losing them to a "clear the demo" click would be a
 * nasty surprise.
 */
export const wipeLab = adminAction(
  z.object({ confirm: z.literal("DELETE") }),
  async () => {
    const current = await loadLab();
    await db.insert(snapshots).values({
      id: newId(),
      label: `Before wipe, ${new Date().toLocaleDateString()}`,
      occurredAt: new Date(),
      summaryMarkdown: "Captured automatically before the lab was cleared.",
      payload: serializeLab(current, { includeSettings: false }),
      isPublic: false,
    });

    await applyLabFile(
      {
        version: 1,
        lab: {
          zones: [],
          racks: [],
          devices: [],
          ports: [],
          cables: [],
          workloads: [],
          wanLinks: [],
          pages: [],
          media: [],
        },
      },
      { keepPages: true },
    );
    await updateSettings({ demoSeeded: false });
    touch();
    return { ok: true };
  },
  { name: "lab.wipe", summary: () => "Cleared every rack and device" },
);

/** Produces the download payload for a full backup. */
export const exportLab = adminAction(
  z.object({ includeSettings: z.boolean().default(true) }),
  async (input) => {
    const lab = await loadLab();
    const settings = await getSettings();
    const pageRows = await db.select().from(pages).all();

    // Images travel with the lab, or "imports cleanly into another instance"
    // would mean every rack photo arriving broken. An image whose file has gone
    // missing is exported as metadata alone rather than failing the whole backup.
    const mediaRows = await listMedia();
    const mediaWithData = await Promise.all(
      mediaRows.map(async (m) => {
        const bytes = await readMedia(m.id, "large");
        return {
          id: m.id,
          originalName: m.originalName,
          mimeType: m.mimeType,
          width: m.width,
          height: m.height,
          bytes: m.bytes,
          sha256: m.sha256,
          altText: m.altText,
          data: bytes ? bytes.toString("base64") : undefined,
        };
      }),
    );

    const file = serializeLab(lab, {
      includeSettings: input.includeSettings,
      pages: pageRows.map((p) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        summary: p.summary,
        bodyMarkdown: p.bodyMarkdown,
        isPublic: p.isPublic,
        showInNav: p.showInNav,
        sortOrder: p.sortOrder,
      })),
      media: mediaWithData,
    });

    return {
      filename: `${slugify(settings.siteTitle)}-${new Date().toISOString().slice(0, 10)}.json`,
      json: JSON.stringify(file, null, 2),
    };
  },
  { name: "lab.export", summary: () => "Exported a backup" },
);
