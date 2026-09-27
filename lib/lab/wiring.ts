import {
  CABLE_CATEGORIES,
  cableCategory,
  portCapacity,
  portCategory,
  type CableCategory,
  type CableEnd,
} from "@/lib/specs/cabling";
import { deviceType } from "@/lib/specs/deviceTypes";
import type { CableEndpoint, LabCable, LabDevice } from "./types";

/**
 * The cabling rules, applied to a loaded lab.
 *
 * `lib/specs/cabling` knows what fits what in the abstract; this knows which
 * ports are already in use and which device a port belongs to. Pure, so the
 * editor, the category pages and the tests share one answer.
 */

export type LabPort = LabDevice["ports"][number];

/** Every cable in each port. A cable looped back to its own device counts twice. */
export function cablesByPort(cables: LabCable[]): Map<string, LabCable[]> {
  const out = new Map<string, LabCable[]>();
  for (const cable of cables) {
    for (const id of [cable.a.portId, cable.b.portId]) {
      const list = out.get(id);
      if (list) list.push(cable);
      else out.set(id, [cable]);
    }
  }
  return out;
}

export function endFor(
  port: Pick<LabPort, "kind">,
  device: Pick<LabDevice, "typeSlug">,
  adapter: string | null = null,
): CableEnd {
  return { kind: port.kind, deviceTypeSlug: device.typeSlug, adapter };
}

/** Room left in a port: 0 when it is full, Infinity for an access point's radio. */
export function roomIn(
  port: LabPort,
  device: LabDevice,
  byPort: Map<string, LabCable[]>,
): number {
  return portCapacity(port.kind, device.typeSlug) - (byPort.get(port.id)?.length ?? 0);
}

/** The other end of a cable, seen from one of its ports. */
export function farEnd(cable: LabCable, portId: string): CableEndpoint {
  return cable.a.portId === portId ? cable.b : cable.a;
}

/** The adapter fitted on a cable at a given port, if any. */
export function adapterAt(cable: LabCable, portId: string): string | null {
  return cable.a.portId === portId ? cable.aAdapter : cable.bAdapter;
}

export function cablesIn(cables: LabCable[], category: CableCategory): LabCable[] {
  return cables.filter((c) => cableCategory(c.medium) === category);
}

export function portsIn(device: LabDevice, category: CableCategory): LabPort[] {
  return device.ports.filter((p) => portCategory(p.kind) === category);
}

/**
 * The category a device is mostly about, for links to "its ports".
 *
 * Whatever most of its ports are; for a device with none yet, whatever its
 * type suggests — a PDU is power, a monitor is a display, anything else is
 * most likely going on the network.
 */
export function mainCategory(device: LabDevice): CableCategory {
  const counts = new Map<CableCategory, number>();
  for (const port of device.ports) {
    const category = portCategory(port.kind);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  let best: CableCategory | null = null;
  for (const category of CABLE_CATEGORIES) {
    const n = counts.get(category) ?? 0;
    if (n > 0 && (best === null || n > (counts.get(best) ?? 0))) best = category;
  }
  if (best) return best;

  const type = deviceType(device.typeSlug);
  if (type.group === "power") return "power";
  if (device.typeSlug === "monitor") return "display";
  return "network";
}

/** Where to edit a device's ports. */
export function portsHref(device: LabDevice): string {
  return `/admin/cabling/${mainCategory(device)}?device=${device.id}&tab=ports`;
}
