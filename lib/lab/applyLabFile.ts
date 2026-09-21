import "server-only";

import { db } from "@/db";
import {
  cables,
  devices,
  pages,
  ports,
  racks,
  wanLinks,
  workloads,
  zones,
} from "@/db/schema";
import {
  checkPlacement,
  claimFor,
  placementCells,
  shelfClearance,
  type OccupancyMap,
} from "@/lib/editor/occupancy";
import { updateSettings } from "@/lib/settings";
import { asWidthFraction, hostingOf, normalizeMount } from "@/lib/specs/deviceTypes";
import { orderByHost } from "./labFile";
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
}

/**
 * Finds devices in a lab file whose rack position collides with another.
 *
 * A file can predate the placement rules, or have been edited by hand, and a
 * failed restore would be far worse than an imperfect one — so an offender
 * loses its position rather than the whole import. It still arrives, still
 * keeps its ports and specs, and the caller reports how many need re-mounting.
 */
function unplaceableDevices(content: LabContent): Set<string> {
  const byRack = new Map<string, LabContent["devices"]>();
  for (const device of content.devices) {
    if (!device.rackId) continue;
    const list = byRack.get(device.rackId) ?? [];
    list.push(device);
    byRack.set(device.rackId, list);
  }

  const unplaceable = new Set<string>();
  for (const [rackId, list] of byRack) {
    const rack = content.racks.find((r) => r.id === rackId);
    if (!rack) continue;

    const placements = list.map((device) => ({
      id: device.id,
      typeSlug: device.typeSlug,
      mountStyle: device.mountStyle,
      parentDeviceId: device.parentDeviceId ?? null,
      uStart: device.uStart ?? null,
      uHeight: device.uHeight,
      widthFraction: asWidthFraction(device.widthFraction),
      face: device.face,
    }));

    // Worked out across the whole rack before the replay starts. A file lists
    // devices in whatever order it likes, so a shelf is routinely read before
    // the Pi standing on it — and a shelf whose clearance was still unknown
    // would claim one unit here and two once loaded, letting a collision
    // through the very check that exists to catch it.
    const clearance = shelfClearance(placements);

    // Built up one device at a time so the first device to claim a unit keeps
    // it and only the later arrival is unmounted.
    const occupancy: OccupancyMap = new Map();
    for (const placement of placements) {
      const claim = claimFor(rack, placement, clearance.get(placement.id) ?? 0);
      if (!claim) continue;

      const result = checkPlacement(rack, occupancy, {
        ...claim,
        deviceId: placement.id,
      });
      if (!result.ok) {
        unplaceable.add(placement.id);
        continue;
      }
      // The claim, not the plate: whatever this device is holding open stays
      // held open against the devices read after it.
      for (const cell of placementCells(claim)) {
        occupancy.set(cell, placement.id);
      }
    }
  }
  return unplaceable;
}

export async function applyLabFile(
  file: LabFile,
  options: ApplyOptions = {},
): Promise<ApplyResult> {
  const content = file.lab;
  const unplaceable = unplaceableDevices(content);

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
            formFactor: r.formFactor,
            sitsOnRackId: r.sitsOnRackId ?? null,
            uHeight: r.uHeight,
            uNumbering: r.uNumbering,
            holeType: r.holeType,
            mountingHardware: r.mountingHardware,
            widthMm: r.widthMm ?? null,
            depthMm: r.depthMm ?? null,
            purposeMarkdown: r.purposeMarkdown,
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
  };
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
