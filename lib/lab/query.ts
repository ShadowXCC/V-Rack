import "server-only";

import { cache } from "react";
import { asc } from "drizzle-orm";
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
import { getSettings } from "@/lib/settings";
import { hostingOf, normalizeMount } from "@/lib/specs/deviceTypes";
import type {
  CableEndpoint,
  Lab,
  LabCable,
  LabDevice,
  LabRack,
  LabWorkload,
} from "./types";

/**
 * Loads the entire lab in one pass.
 *
 * A homelab is a few hundred rows, so this reads every table and assembles the
 * tree in memory rather than issuing nested queries per rack. It is a handful
 * of indexed scans against a local SQLite file — cheaper than the round trips
 * a lazier approach would need, and it gives every view the same object.
 *
 * Memoised per request, so a layout and the page inside it share one read
 * rather than each paying for their own. That is what lets the admin sidebar
 * derive its recents from the whole lab without costing the page anything.
 * It is request-scoped only — nothing is cached between requests, so a write
 * followed by `revalidatePath` still re-reads.
 */
export const loadLab = cache(async (): Promise<Lab> => {
  const [
    settingsRow,
    zoneRows,
    rackRows,
    deviceRows,
    portRows,
    cableRows,
    workloadRows,
    wanRows,
    pageRows,
  ] = await Promise.all([
    getSettings(),
    db.select().from(zones).orderBy(asc(zones.sortOrder)).all(),
    db.select().from(racks).orderBy(asc(racks.sortOrder)).all(),
    db.select().from(devices).orderBy(asc(devices.sortOrder)).all(),
    db.select().from(ports).orderBy(asc(ports.index)).all(),
    db.select().from(cables).all(),
    db.select().from(workloads).orderBy(asc(workloads.sortOrder)).all(),
    db.select().from(wanLinks).orderBy(asc(wanLinks.sortOrder)).all(),
    db.select().from(pages).orderBy(asc(pages.sortOrder)).all(),
  ]);

  const portsByDevice = groupBy(portRows, (p) => p.deviceId);

  /* Workloads nest arbitrarily deep: hypervisor > VM > runtime > service. */
  const workloadNodes = new Map<string, LabWorkload>(
    workloadRows.map((w) => [w.id, { ...w, children: [] }]),
  );
  const rootWorkloadsByDevice = new Map<string, LabWorkload[]>();
  for (const workload of workloadRows) {
    const node = workloadNodes.get(workload.id)!;
    const parent = workload.parentWorkloadId
      ? workloadNodes.get(workload.parentWorkloadId)
      : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      const list = rootWorkloadsByDevice.get(workload.deviceId) ?? [];
      list.push(node);
      rootWorkloadsByDevice.set(workload.deviceId, list);
    }
  }

  /* Devices nest a level or two in practice — a Pi on a shelf, a HAT on the
     Pi — but the structure allows deeper without special-casing. */
  const typeById = new Map(deviceRows.map((d) => [d.id, d.typeSlug]));

  const deviceNodes = new Map<string, LabDevice>(
    deviceRows.map((d) => [
      d.id,
      {
        ...d,
        // The three placement columns only mean anything together, and a row
        // can predate the rules that tie them — written by an older version,
        // or by a migration that could not know what each host was. Reading
        // them through the normaliser costs nothing and means no view has to
        // second-guess what it was handed. What being carried means comes
        // from the host's type: a shelf holds, a board carries.
        ...normalizeMount(
          d,
          d.parentDeviceId
            ? hostingOf(typeById.get(d.parentDeviceId) ?? "")?.childMountStyle
            : undefined,
        ),
        ports: portsByDevice.get(d.id) ?? [],
        workloads: rootWorkloadsByDevice.get(d.id) ?? [],
        children: [],
      },
    ]),
  );

  const rootDevices: LabDevice[] = [];
  for (const device of deviceRows) {
    const node = deviceNodes.get(device.id)!;
    const parent = device.parentDeviceId
      ? deviceNodes.get(device.parentDeviceId)
      : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      rootDevices.push(node);
    }
  }

  const rackList: LabRack[] = rackRows.map((rack) => ({
    ...rack,
    devices: rootDevices.filter((d) => d.rackId === rack.id),
  }));

  const looseDevices = rootDevices.filter((d) => d.rackId === null);

  /* Cable endpoints are resolved here so the renderer never has to look a port
     up mid-draw, and so a dangling reference is dropped once rather than
     crashing a view. */
  const portIndex = new Map(portRows.map((p) => [p.id, p]));
  const resolvedCables: LabCable[] = [];
  for (const cable of cableRows) {
    const a = resolveEndpoint(cable.aPortId, portIndex, deviceNodes);
    const b = resolveEndpoint(cable.bPortId, portIndex, deviceNodes);
    if (a && b) resolvedCables.push({ ...cable, a, b });
  }

  return {
    settings: settingsRow,
    zones: zoneRows,
    racks: rackList,
    looseDevices,
    cables: resolvedCables,
    wanLinks: wanRows,
    pages: pageRows.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      summary: p.summary,
      sortOrder: p.sortOrder,
      showInNav: p.showInNav,
    })),
  };
});

function resolveEndpoint(
  portId: string,
  portIndex: Map<string, typeof ports.$inferSelect>,
  deviceIndex: Map<string, LabDevice>,
): CableEndpoint | null {
  const port = portIndex.get(portId);
  if (!port) return null;
  const device = deviceIndex.get(port.deviceId);
  if (!device) return null;
  return {
    portId: port.id,
    portLabel: port.label,
    portKind: port.kind,
    face: port.face,
    deviceId: device.id,
    deviceName: device.name,
    rackId: device.rackId,
  };
}

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}
