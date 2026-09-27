import { cableCategory } from "@/lib/specs/cabling";
import { deviceType } from "@/lib/specs/deviceTypes";
import {
  isNetworkPortKind,
  totalCores,
  totalRamGb,
  totalStorageTb,
  totalThreads,
} from "@/lib/specs/common";
import { consumesUnits, usedUnits } from "@/lib/editor/occupancy";
import type { Lab, LabDevice } from "./types";
import { flattenDevices, flattenWorkloads } from "./types";

/**
 * Whole-lab aggregates.
 *
 * Everything here falls out of data the hoster already entered for other
 * reasons, which is the point: documenting a server's RAM to show it off also
 * produces a credible "how much memory is in this lab" figure for free.
 */

export interface RackCapacity {
  rackId: string;
  name: string;
  uHeight: number;
  usedU: number;
  freeU: number;
  deviceCount: number;
}

export interface PortSummary {
  speedMbps: number | null;
  total: number;
  used: number;
  free: number;
}

export interface StorageBreakdown {
  medium: string;
  capacityTb: number;
  driveCount: number;
}

export interface LabStats {
  deviceCount: number;
  rackCount: number;
  deviceCountByType: { slug: string; label: string; count: number; hue: number }[];

  physicalCores: number;
  logicalThreads: number;
  cpuCount: number;
  ramGb: number;
  rawStorageTb: number;
  storageByMedium: StorageBreakdown[];

  portsBySpeed: PortSummary[];
  cableCount: number;
  cableLengthM: number;

  workloadCounts: { vms: number; containers: number; services: number; hosts: number };

  rackCapacity: RackCapacity[];
  totalU: number;
  usedU: number;

  wanDownMbps: number;
  wanUpMbps: number;
  /**
   * What the connections cost each month, in cents. Null when none is priced —
   * which includes a visitor's view whenever costs are hidden.
   */
  wanMonthlyCents: number | null;

  /** Sum of recorded purchase prices, in cents. Null when nothing is priced. */
  investedCents: number | null;
}

export function computeStats(lab: Lab): LabStats {
  const devices = flattenDevices(lab);

  const byType = new Map<string, number>();
  for (const device of devices) {
    byType.set(device.typeSlug, (byType.get(device.typeSlug) ?? 0) + 1);
  }

  let physicalCores = 0;
  let logicalThreads = 0;
  let cpuCount = 0;
  let ramGb = 0;
  let rawStorageTb = 0;
  const storageByMedium = new Map<string, { tb: number; drives: number }>();
  let investedCents: number | null = null;

  // A rack is bought like anything else, so it counts toward what the lab cost.
  for (const rack of lab.racks) {
    if (rack.priceCents != null) {
      investedCents = (investedCents ?? 0) + rack.priceCents;
    }
  }

  for (const device of devices) {
    if (device.priceCents != null) {
      investedCents = (investedCents ?? 0) + device.priceCents;
    }

    const specs = device.specs;
    if (specs.kind === "compute") {
      physicalCores += totalCores(specs.cpu);
      logicalThreads += totalThreads(specs.cpu);
      if (specs.cpu?.cores) cpuCount += specs.cpu.count ?? 1;
      ramGb += totalRamGb(specs.ram);
      rawStorageTb += totalStorageTb(specs.storage);
      for (const entry of specs.storage ?? []) {
        const medium = entry.medium ?? "other";
        const bucket = storageByMedium.get(medium) ?? { tb: 0, drives: 0 };
        bucket.tb += (entry.count ?? 0) * (entry.capacityTb ?? 0);
        bucket.drives += entry.count ?? 0;
        storageByMedium.set(medium, bucket);
      }
    }

    if (specs.kind === "disk-shelf") {
      rawStorageTb += totalStorageTb(specs.populated);
      for (const entry of specs.populated ?? []) {
        const medium = entry.medium ?? "other";
        const bucket = storageByMedium.get(medium) ?? { tb: 0, drives: 0 };
        bucket.tb += (entry.count ?? 0) * (entry.capacityTb ?? 0);
        bucket.drives += entry.count ?? 0;
        storageByMedium.set(medium, bucket);
      }
    }

    if (specs.kind === "cloud" && specs.storageGb) {
      rawStorageTb += specs.storageGb / 1000;
    }
  }

  /* Port utilisation: a switch with no free ports is a real planning problem,
     so free ports are counted rather than just totals. */
  const connectedPortIds = new Set<string>();
  for (const cable of lab.cables) {
    connectedPortIds.add(cable.a.portId);
    connectedPortIds.add(cable.b.portId);
  }

  const speedBuckets = new Map<number, { total: number; used: number }>();
  for (const device of devices) {
    for (const port of device.ports) {
      // Only ports you could plug a machine into; a spare HDMI socket is not
      // network capacity.
      if (!isNetworkPortKind(port.kind)) continue;
      const key = port.speedMbps ?? 0;
      const bucket = speedBuckets.get(key) ?? { total: 0, used: 0 };
      bucket.total += 1;
      if (connectedPortIds.has(port.id)) bucket.used += 1;
      speedBuckets.set(key, bucket);
    }
  }

  const portsBySpeed: PortSummary[] = [...speedBuckets.entries()]
    .map(([speed, b]) => ({
      speedMbps: speed === 0 ? null : speed,
      total: b.total,
      used: b.used,
      free: b.total - b.used,
    }))
    .sort((a, b) => (b.speedMbps ?? 0) - (a.speedMbps ?? 0));

  const dataCables = lab.cables.filter((c) => cableCategory(c.medium) === "network");
  const cableLengthM =
    dataCables.reduce((sum, c) => sum + (c.lengthCm ?? 0), 0) / 100;

  const workloadCounts = { vms: 0, containers: 0, services: 0, hosts: 0 };
  for (const device of devices) {
    for (const workload of flattenWorkloads(device.workloads)) {
      if (workload.kind === "vm") workloadCounts.vms += 1;
      else if (workload.kind === "container") workloadCounts.containers += 1;
      else if (workload.kind === "service") workloadCounts.services += 1;
      else workloadCounts.hosts += 1;
    }
  }

  const rackCapacity: RackCapacity[] = lab.racks
    .filter((rack) => rack.uHeight > 0)
    .map((rack) => {
      const used = usedUnits(rack, rack.devices);
      return {
        rackId: rack.id,
        name: rack.name,
        uHeight: rack.uHeight,
        usedU: used,
        freeU: Math.max(0, rack.uHeight - used),
        deviceCount: countRackDevices(rack.devices),
      };
    });

  return {
    deviceCount: devices.length,
    rackCount: lab.racks.length,
    deviceCountByType: [...byType.entries()]
      .map(([slug, count]) => {
        const type = deviceType(slug);
        return { slug, label: type.label, count, hue: type.hue };
      })
      .sort((a, b) => b.count - a.count),

    physicalCores,
    logicalThreads,
    cpuCount,
    ramGb,
    rawStorageTb,
    storageByMedium: [...storageByMedium.entries()]
      .map(([medium, b]) => ({
        medium,
        capacityTb: b.tb,
        driveCount: b.drives,
      }))
      .sort((a, b) => b.capacityTb - a.capacityTb),

    portsBySpeed,
    cableCount: dataCables.length,
    cableLengthM,

    workloadCounts,

    rackCapacity,
    totalU: rackCapacity.reduce((s, r) => s + r.uHeight, 0),
    usedU: rackCapacity.reduce((s, r) => s + r.usedU, 0),

    wanDownMbps: lab.wanLinks.reduce((s, w) => s + (w.downMbps ?? 0), 0),
    wanUpMbps: lab.wanLinks.reduce((s, w) => s + (w.upMbps ?? 0), 0),
    wanMonthlyCents: lab.wanLinks.reduce<number | null>(
      (total, w) =>
        w.monthlyCostCents == null ? total : (total ?? 0) + w.monthlyCostCents,
      null,
    ),

    investedCents,
  };
}

function countRackDevices(devices: LabDevice[]): number {
  let count = 0;
  for (const device of devices) {
    count += 1 + countRackDevices(device.children);
  }
  return count;
}

export { consumesUnits };
