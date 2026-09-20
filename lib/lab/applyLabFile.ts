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
  buildOccupancy,
  checkPlacement,
  consumesUnits,
  type OccupancyMap,
} from "@/lib/editor/occupancy";
import { updateSettings } from "@/lib/settings";
import { asWidthFraction } from "@/lib/specs/deviceTypes";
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

    // Built up one device at a time so the first device to claim a unit keeps
    // it and only the later arrival is unmounted.
    const occupancy: OccupancyMap = new Map();
    for (const device of list) {
      const placement = {
        id: device.id,
        typeSlug: device.typeSlug,
        mountStyle: device.mountStyle,
        parentDeviceId: device.parentDeviceId ?? null,
        uStart: device.uStart ?? null,
        uHeight: device.uHeight,
        widthFraction: asWidthFraction(device.widthFraction),
        face: device.face,
      };
      if (!consumesUnits(placement) || placement.uStart == null) continue;

      const result = checkPlacement(rack, occupancy, {
        uStart: placement.uStart,
        uHeight: placement.uHeight,
        widthFraction: placement.widthFraction,
        face: placement.face,
        deviceId: placement.id,
      });
      if (!result.ok) {
        unplaceable.add(device.id);
        continue;
      }
      for (const [cell, id] of buildOccupancy([placement])) {
        occupancy.set(cell, id);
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
      // A host must be inserted before anything it carries. Chains run deeper
      // than one level — a HAT on a Pi on a shelf — so this is a real
      // topological walk rather than a split into "parented" and "not".
      // Cycles are rejected before we get here, and anything left unvisited is
      // appended so a device can never be dropped.
      const byId = new Map(content.devices.map((d) => [d.id, d]));
      const ordered: typeof content.devices = [];
      const seen = new Set<string>();

      const place = (device: (typeof content.devices)[number]) => {
        if (seen.has(device.id)) return;
        // Marked before the walk up, so a cycle stops here instead of looping.
        seen.add(device.id);
        const host = device.parentDeviceId
          ? byId.get(device.parentDeviceId)
          : undefined;
        if (host) place(host);
        ordered.push(device);
      };

      for (const device of content.devices) place(device);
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
            mountStyle: d.mountStyle,
            uStart: unplaceable.has(d.id) ? null : d.uStart ?? null,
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
