import type { LabContent } from "./labFile";

/**
 * What changed between two eras.
 *
 * The timeline's value is not a list of snapshots, it is the story of how the
 * lab got here — so each era is shown against the one before it. Changes are
 * matched by id first and then by name, because a device that was deleted and
 * re-created is, to a reader, the same machine.
 */

export type ChangeKind = "added" | "removed" | "changed";

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface DeviceChange {
  kind: ChangeKind;
  id: string;
  name: string;
  typeSlug: string;
  rackName: string | null;
  fields: FieldChange[];
}

export interface RackChange {
  kind: ChangeKind;
  id: string;
  name: string;
  fields: FieldChange[];
}

export interface LabDiff {
  devices: DeviceChange[];
  racks: RackChange[];
  summary: {
    devicesAdded: number;
    devicesRemoved: number;
    devicesChanged: number;
    racksAdded: number;
    racksRemoved: number;
  };
  /** True when nothing at all differs. */
  empty: boolean;
}

/** Device fields worth surfacing in a history view. */
const TRACKED: {
  key: keyof LabContent["devices"][number];
  label: string;
}[] = [
  { key: "name", label: "Name" },
  { key: "typeSlug", label: "Type" },
  { key: "vendor", label: "Vendor" },
  { key: "model", label: "Model" },
  { key: "rackId", label: "Rack" },
  { key: "parentDeviceId", label: "Mounted on" },
  { key: "mountStyle", label: "Mounting" },
  { key: "uStart", label: "Position" },
  { key: "uHeight", label: "Height" },
  { key: "status", label: "Status" },
  { key: "hostname", label: "Hostname" },
  { key: "powerIdleW", label: "Idle draw" },
];

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

export function diffLabs(
  previous: LabContent | null,
  current: LabContent,
): LabDiff {
  if (!previous) {
    return {
      devices: current.devices.map((d) => ({
        kind: "added" as const,
        id: d.id,
        name: d.name,
        typeSlug: d.typeSlug,
        rackName: rackNameOf(current, d.rackId),
        fields: [],
      })),
      racks: current.racks.map((r) => ({
        kind: "added" as const,
        id: r.id,
        name: r.name,
        fields: [],
      })),
      summary: {
        devicesAdded: current.devices.length,
        devicesRemoved: 0,
        devicesChanged: 0,
        racksAdded: current.racks.length,
        racksRemoved: 0,
      },
      empty: current.devices.length === 0 && current.racks.length === 0,
    };
  }

  const { previous: prevDevices, current: currDevices } = alignKeys(
    previous.devices,
    current.devices,
  );

  const devices: DeviceChange[] = [];

  for (const [key, device] of currDevices) {
    const before = prevDevices.get(key);
    if (!before) {
      devices.push({
        kind: "added",
        id: device.id,
        name: device.name,
        typeSlug: device.typeSlug,
        rackName: rackNameOf(current, device.rackId),
        fields: [],
      });
      continue;
    }

    const fields: FieldChange[] = [];
    for (const { key: field, label } of TRACKED) {
      const from = before[field];
      const to = device[field];
      if (show(from) === show(to)) continue;

      // Rack ids mean nothing to a reader, so they are resolved to names.
      if (field === "rackId") {
        fields.push({
          field: label,
          from: rackNameOf(previous, before.rackId) ?? "Not racked",
          to: rackNameOf(current, device.rackId) ?? "Not racked",
        });
      } else if (field === "parentDeviceId") {
        // Likewise for a host: "gained a PoE HAT" is the readable half of this
        // change, and it only reads that way with the names resolved.
        fields.push({
          field: label,
          from: deviceNameOf(previous, before.parentDeviceId) ?? "Nothing",
          to: deviceNameOf(current, device.parentDeviceId) ?? "Nothing",
        });
      } else {
        fields.push({ field: label, from: show(from), to: show(to) });
      }
    }

    if (fields.length > 0) {
      devices.push({
        kind: "changed",
        id: device.id,
        name: device.name,
        typeSlug: device.typeSlug,
        rackName: rackNameOf(current, device.rackId),
        fields,
      });
    }
  }

  for (const [key, device] of prevDevices) {
    if (currDevices.has(key)) continue;
    devices.push({
      kind: "removed",
      id: device.id,
      name: device.name,
      typeSlug: device.typeSlug,
      rackName: rackNameOf(previous, device.rackId),
      fields: [],
    });
  }

  const { previous: prevRacks, current: currRacks } = alignKeys(
    previous.racks,
    current.racks,
  );
  const racks: RackChange[] = [];

  for (const [key, rack] of currRacks) {
    const before = prevRacks.get(key);
    if (!before) {
      racks.push({ kind: "added", id: rack.id, name: rack.name, fields: [] });
      continue;
    }
    const fields: FieldChange[] = [];
    if (before.uHeight !== rack.uHeight) {
      fields.push({
        field: "Height",
        from: `${before.uHeight}U`,
        to: `${rack.uHeight}U`,
      });
    }
    if (before.name !== rack.name) {
      fields.push({ field: "Name", from: before.name, to: rack.name });
    }
    if (before.formFactor !== rack.formFactor) {
      fields.push({
        field: "Form factor",
        from: before.formFactor,
        to: rack.formFactor,
      });
    }
    if (fields.length > 0) {
      racks.push({ kind: "changed", id: rack.id, name: rack.name, fields });
    }
  }

  for (const [key, rack] of prevRacks) {
    if (!currRacks.has(key)) {
      racks.push({ kind: "removed", id: rack.id, name: rack.name, fields: [] });
    }
  }

  const summary = {
    devicesAdded: devices.filter((d) => d.kind === "added").length,
    devicesRemoved: devices.filter((d) => d.kind === "removed").length,
    devicesChanged: devices.filter((d) => d.kind === "changed").length,
    racksAdded: racks.filter((r) => r.kind === "added").length,
    racksRemoved: racks.filter((r) => r.kind === "removed").length,
  };

  return {
    devices: devices.sort(byKind),
    racks: racks.sort(byKind),
    summary,
    empty: devices.length === 0 && racks.length === 0,
  };
}

const KIND_ORDER: Record<ChangeKind, number> = {
  added: 0,
  changed: 1,
  removed: 2,
};

function byKind(a: { kind: ChangeKind }, b: { kind: ChangeKind }): number {
  return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
}

/**
 * Indexes items by a stable key.
 *
 * The key is the id where both sides share one, and the normalised name
 * otherwise. Re-creating a device with the same name then reads as "unchanged"
 * rather than as a delete plus an add, which is what someone scrolling the
 * timeline actually means — eras authored by hand rarely reuse ids.
 */
function indexBy<T extends { id: string; name: string }>(
  items: T[],
): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) map.set(item.id, item);
  return map;
}

/** Rekeys the two sides so name matches line up before the diff runs. */
function alignKeys<T extends { id: string; name: string }>(
  previous: T[],
  current: T[],
): { previous: Map<string, T>; current: Map<string, T> } {
  const prevById = indexBy(previous);
  const currById = indexBy(current);

  const prevByName = new Map<string, T>();
  for (const item of previous) {
    const key = item.name.trim().toLowerCase();
    if (!prevByName.has(key)) prevByName.set(key, item);
  }

  const prevOut = new Map(prevById);
  const currOut = new Map<string, T>();

  for (const [id, item] of currById) {
    if (prevById.has(id)) {
      currOut.set(id, item);
      continue;
    }
    // No id match: try the name, and only if that previous item was not
    // already claimed by an id match of its own.
    const byName = prevByName.get(item.name.trim().toLowerCase());
    if (byName && !currById.has(byName.id)) {
      currOut.set(byName.id, item);
    } else {
      currOut.set(id, item);
    }
  }

  return { previous: prevOut, current: currOut };
}

function rackNameOf(
  content: LabContent,
  rackId: string | null | undefined,
): string | null {
  if (!rackId) return null;
  return content.racks.find((r) => r.id === rackId)?.name ?? null;
}

function deviceNameOf(
  content: LabContent | null,
  deviceId: string | null | undefined,
): string | null {
  if (!content || !deviceId) return null;
  return content.devices.find((d) => d.id === deviceId)?.name ?? null;
}
