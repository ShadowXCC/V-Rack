import "server-only";

import { db } from "@/db";
import {
  cables,
  devices,
  media,
  pages,
  ports,
  racks,
  wanLinks,
  workloads,
  zones,
} from "@/db/schema";
import { restoreMediaFile } from "@/lib/media/store";
import { updateSettings } from "@/lib/settings";
import { parseDetails } from "@/lib/specs/cabling";
import { hostingOf, normalizeMount } from "@/lib/specs/deviceTypes";
import { inferredMountWidth } from "@/lib/specs/mountWidth";
import { orderByHost } from "./labFile";
import { unplaceableDevices } from "./unplaceable";
import type { LabContent, LabFile } from "./labFile";

/**
 * Replaces the live lab with the contents of a lab file.
 *
 * Import, restoring a history era, and seeding the demo lab all land here, so
 * the code path that matters most is the one that runs on every fresh install.
 * The whole thing is one transaction: a restore either happens or it doesn't,
 * never halfway.
 */

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface ApplyOptions {
  /** Also overwrite site settings. Off for era restores. */
  applySettings?: boolean;
  /** Keep existing pages; era restores should not delete the write-ups. */
  keepPages?: boolean;
}

export interface ApplyResult {
  racks: number;
  devices: number;
  ports: number;
  cables: number;
  workloads: number;
  /** Devices that arrived overlapping and came in unmounted instead. */
  unplaced: number;
  /** Images restored from the file. */
  media: number;
  /** Images the file described but could not supply. */
  mediaSkipped: number;
}

export async function applyLabFile(
  file: LabFile,
  options: ApplyOptions = {},
): Promise<ApplyResult> {
  const content = file.lab;
  const unplaceable = unplaceableDevices(content);

  // Images are restored before the transaction, because writing files is async
  // and the transaction is not. Media rows are never deleted on import, so an
  // id this instance already knows is left alone — its file is already here, and
  // `imageId` will resolve either way.
  const restored = await restoreMedia(content.media);

  // Written as a synchronous better-sqlite3 transaction: SQLite gives us a real
  // all-or-nothing restore for free, and a partially applied lab would be far
  // worse than a failed one.
  db.transaction((tx) => {
    // Order matters on the way out because of foreign keys.
    tx.delete(cables).run();
    tx.delete(ports).run();
    tx.delete(workloads).run();
    tx.delete(wanLinks).run();
    tx.delete(devices).run();
    tx.delete(racks).run();
    tx.delete(zones).run();
    if (!options.keepPages) tx.delete(pages).run();

    // Before racks and devices, both of which have an `imageId` foreign key
    // pointing here. Media rows are never deleted above, so this only ever adds
    // the ids this instance did not already have.
    if (restored.rows.length) {
      tx.insert(media).values(restored.rows).run();
    }

    if (content.zones.length) {
      tx.insert(zones)
        .values(
          content.zones.map((z) => ({
            id: z.id,
            name: z.name,
            description: z.description,
            sortOrder: z.sortOrder,
          })),
        )
        .run();
    }

    if (content.racks.length) {
      tx.insert(racks)
        .values(
          content.racks.map((r) => ({
            id: r.id,
            zoneId: r.zoneId ?? null,
            name: r.name,
            vendor: r.vendor,
            model: r.model,
            formFactor: r.formFactor,
            sitsOnRackId: r.sitsOnRackId ?? null,
            uHeight: r.uHeight,
            uNumbering: r.uNumbering,
            holeType: r.holeType,
            mountingHardware: r.mountingHardware,
            widthMm: r.widthMm ?? null,
            depthMm: r.depthMm ?? null,
            frameStyle: r.frameStyle ?? null,
            purposeMarkdown: r.purposeMarkdown,
            purchasedAt: toDate(r.purchasedAt),
            priceCents: r.priceCents ?? null,
            imageId: r.imageId ?? null,
            sortOrder: r.sortOrder,
            isPublic: r.isPublic,
          })),
        )
        .run();
    }

    if (content.devices.length) {
      // A host must exist before anything it carries, at any depth.
      const ordered = orderByHost(content.devices);
      // A shelf holds, a board carries: which one a child is mounted as comes
      // from the host's type, not from whatever the file happened to say.
      const typeById = new Map(content.devices.map((d) => [d.id, d.typeSlug]));
      tx.insert(devices)
        .values(
          ordered.map((d) => ({
            id: d.id,
            rackId: d.rackId ?? null,
            parentDeviceId: d.parentDeviceId ?? null,
            catalogModelId: d.catalogModelId ?? null,
            typeSlug: d.typeSlug,
            name: d.name,
            vendor: d.vendor,
            model: d.model,
            // A file can carry a mount style this version no longer has, or
            // one that disagrees with the other two columns. Anything that
            // lost its position comes back unplaced rather than vanishing —
            // it is listed in the editor, so it can actually be fixed.
            ...normalizeMount(
              {
                mountStyle: d.mountStyle,
                uStart: unplaceable.has(d.id) ? null : d.uStart ?? null,
                parentDeviceId: d.parentDeviceId ?? null,
              },
              d.parentDeviceId
                ? hostingOf(typeById.get(d.parentDeviceId) ?? "")?.childMountStyle
                : undefined,
            ),
            uHeight: d.uHeight,
            face: d.face,
            widthFraction: d.widthFraction,
            // A file written before devices had a width gets one worked out
            // from what it does say, the same way the 0003 migration does for
            // rows that predate the column.
            mountWidth: d.mountWidth ?? inferredMountWidth(d),
            surfaceX: d.surfaceX ?? null,
            surfaceY: d.surfaceY ?? null,
            sortOrder: d.sortOrder,
            powerIdleW: d.powerIdleW ?? null,
            powerMaxW: d.powerMaxW ?? null,
            hostname: d.hostname,
            primaryIp: d.primaryIp,
            macAddress: d.macAddress,
            managementUrl: d.managementUrl,
            serialNumber: d.serialNumber,
            assetTag: d.assetTag,
            firmwareVersion: d.firmwareVersion,
            purchasedAt: toDate(d.purchasedAt),
            priceCents: d.priceCents ?? null,
            warrantyUntil: toDate(d.warrantyUntil),
            status: d.status,
            specs: d.specs,
            notesMarkdown: d.notesMarkdown,
            privateNotes: d.privateNotes,
            imageId: d.imageId ?? null,
            isPublic: d.isPublic,
          })),
        )
        .run();
    }

    if (content.ports.length) {
      tx.insert(ports)
        .values(
          content.ports.map((p) => ({
            id: p.id,
            deviceId: p.deviceId,
            label: p.label,
            kind: p.kind,
            speedMbps: p.speedMbps ?? null,
            poe: p.poe,
            face: p.face,
            index: p.index,
            groupLabel: p.groupLabel,
            isUplink: p.isUplink,
            notes: p.notes,
          })),
        )
        .run();
    }

    if (content.cables.length) {
      tx.insert(cables)
        .values(
          content.cables.map((c) => ({
            id: c.id,
            aPortId: c.aPortId,
            bPortId: c.bPortId,
            medium: c.medium,
            aAdapter: c.aAdapter ?? null,
            bAdapter: c.bAdapter ?? null,
            details: parseDetails(c.details),
            lengthCm: c.lengthCm ?? null,
            colorHex: c.colorHex ?? null,
            negotiatedSpeedMbps: c.negotiatedSpeedMbps ?? null,
            label: c.label,
            notes: c.notes,
            isPublic: c.isPublic,
          })),
        )
        .run();
    }

    if (content.workloads.length) {
      const ordered = [
        ...content.workloads.filter((w) => !w.parentWorkloadId),
        ...content.workloads.filter((w) => w.parentWorkloadId),
      ];
      tx.insert(workloads)
        .values(
          ordered.map((w) => ({
            id: w.id,
            deviceId: w.deviceId,
            parentWorkloadId: w.parentWorkloadId ?? null,
            kind: w.kind,
            name: w.name,
            vendor: w.vendor,
            version: w.version,
            role: w.role,
            vcpu: w.vcpu ?? null,
            ramMb: w.ramMb ?? null,
            diskGb: w.diskGb ?? null,
            url: w.url,
            notesMarkdown: w.notesMarkdown,
            sortOrder: w.sortOrder,
            isPublic: w.isPublic,
          })),
        )
        .run();
    }

    if (content.wanLinks.length) {
      tx.insert(wanLinks)
        .values(
          content.wanLinks.map((w) => ({
            id: w.id,
            name: w.name,
            provider: w.provider,
            medium: w.medium,
            downMbps: w.downMbps ?? null,
            upMbps: w.upMbps ?? null,
            staticIp: w.staticIp,
            monthlyCostCents: w.monthlyCostCents ?? null,
            handoffPortId: w.handoffPortId ?? null,
            notes: w.notes,
            isPublic: w.isPublic,
            sortOrder: w.sortOrder,
          })),
        )
        .run();
    }

    if (!options.keepPages && content.pages.length) {
      tx.insert(pages)
        .values(
          content.pages.map((p) => ({
            id: p.id,
            slug: p.slug,
            title: p.title,
            summary: p.summary,
            bodyMarkdown: p.bodyMarkdown,
            isPublic: p.isPublic,
            showInNav: p.showInNav,
            sortOrder: p.sortOrder,
          })),
        )
        .run();
    }

  });

  if (options.applySettings && file.settings) {
    await updateSettings(file.settings);
  }

  return {
    racks: content.racks.length,
    devices: content.devices.length,
    ports: content.ports.length,
    cables: content.cables.length,
    workloads: content.workloads.length,
    unplaced: unplaceable.size,
    media: restored.rows.length,
    mediaSkipped: restored.skipped,
  };
}

/**
 * Writes the images a lab file carries and returns the rows to insert.
 *
 * An entry with no `data` cannot be restored — it describes a file this instance
 * has never had — so it is counted and skipped rather than inserted as a row
 * pointing at nothing. One unreadable image does not fail the whole restore
 * either: losing a photo is better than losing the lab.
 */
async function restoreMedia(
  entries: LabContent["media"],
): Promise<{ rows: (typeof media.$inferInsert)[]; skipped: number }> {
  if (!entries.length) return { rows: [], skipped: 0 };

  const known = new Set(
    db
      .select({ id: media.id })
      .from(media)
      .all()
      .map((row) => row.id),
  );

  const rows: (typeof media.$inferInsert)[] = [];
  let skipped = 0;

  for (const entry of entries) {
    if (known.has(entry.id)) continue;
    if (!entry.data) {
      skipped += 1;
      continue;
    }

    try {
      const written = await restoreMediaFile(entry.id, entry.data);
      rows.push({
        id: entry.id,
        originalName: entry.originalName,
        mimeType: "image/webp",
        width: written.width,
        height: written.height,
        bytes: written.bytes,
        sha256: written.sha256,
        altText: entry.altText,
      });
    } catch {
      skipped += 1;
    }
  }

  return { rows, skipped };
}

/** Counts used by the import screen's "this will replace X with Y" summary. */
export function summarizeContent(content: LabContent) {
  return {
    zones: content.zones.length,
    racks: content.racks.length,
    devices: content.devices.length,
    ports: content.ports.length,
    cables: content.cables.length,
    workloads: content.workloads.length,
    wanLinks: content.wanLinks.length,
    pages: content.pages.length,
  };
}
