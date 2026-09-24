import { deviceType } from "@/lib/specs/deviceTypes";
import type {
  Cable,
  Device,
  Page,
  Port,
  Rack,
  Settings,
  WanLink,
  Workload,
  Zone,
} from "@/db/schema";

/**
 * The shape the whole app renders from.
 *
 * Both the public floor and the config tool consume a `Lab`, and so does a
 * history era after its payload is rehydrated. Keeping one shape means the
 * rack renderer does not care whether it is drawing today's lab or 2021's.
 */

export interface LabWorkload extends Workload {
  children: LabWorkload[];
}

export interface LabDevice extends Device {
  ports: Port[];
  workloads: LabWorkload[];
  /** Devices sitting on this one, when it is a shelf. */
  children: LabDevice[];
}

export interface LabRack extends Rack {
  devices: LabDevice[];
}

export interface CableEndpoint {
  portId: string;
  portLabel: string;
  portKind: string;
  face: "front" | "rear";
  deviceId: string;
  deviceName: string;
  rackId: string | null;
}

export interface LabCable extends Cable {
  a: CableEndpoint;
  b: CableEndpoint;
}

/** Settings minus anything that should never reach a browser. */
export type LabSettings = Omit<Settings, "id" | "createdAt" | "updatedAt">;

export interface Lab {
  settings: LabSettings;
  zones: Zone[];
  racks: LabRack[];
  /** Devices that belong to no rack at all — floor-standing towers and so on. */
  looseDevices: LabDevice[];
  cables: LabCable[];
  wanLinks: WanLink[];
  pages: Pick<Page, "id" | "slug" | "title" | "summary" | "sortOrder" | "showInNav">[];
}

/** Every device in the lab, including shelf children, as a flat list. */
export function flattenDevices(lab: Lab): LabDevice[] {
  const out: LabDevice[] = [];
  const walk = (devices: LabDevice[]) => {
    for (const device of devices) {
      out.push(device);
      if (device.children.length) walk(device.children);
    }
  };
  for (const rack of lab.racks) walk(rack.devices);
  walk(lab.looseDevices);
  return out;
}

/**
 * Which devices each editor is willing to talk about.
 *
 * These live here rather than in the two editors because the admin sidebar
 * builds deep links from them as well. A link pointing at a device the page
 * filters out lands on the fallback selection with no explanation, so the
 * three callers have to agree — and the only way to guarantee that is to
 * have one definition.
 *
 * Both keep a device that already has rows attached even when its type says
 * otherwise: hiding it would strand the ports and workloads on it.
 */
export function isWirable(device: LabDevice): boolean {
  return deviceType(device.typeSlug).hasPorts || device.ports.length > 0;
}

export function isRunnable(device: LabDevice): boolean {
  return (
    deviceType(device.typeSlug).hasSoftware || device.workloads.length > 0
  );
}

export function flattenWorkloads(workloads: LabWorkload[]): LabWorkload[] {
  const out: LabWorkload[] = [];
  const walk = (list: LabWorkload[]) => {
    for (const w of list) {
      out.push(w);
      if (w.children.length) walk(w.children);
    }
  };
  walk(workloads);
  return out;
}

export function findDevice(lab: Lab, id: string): LabDevice | null {
  return flattenDevices(lab).find((d) => d.id === id) ?? null;
}

export function findRack(lab: Lab, id: string): LabRack | null {
  return lab.racks.find((r) => r.id === id) ?? null;
}
