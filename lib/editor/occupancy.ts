import { asWidthFraction, deviceType, hostingOf } from "@/lib/specs/deviceTypes";
import type { DeviceFace, WidthFraction } from "@/lib/specs/deviceTypes";
import {
  asMountWidth,
  fitsRackWidth,
  rackMountWidth,
  tooWideMessage,
  type MountWidth,
} from "@/lib/specs/mountWidth";
import { isRackKind, rackFormFactor } from "@/lib/specs/rackTypes";
import type { LabDevice, LabRack } from "@/lib/lab/types";

/**
 * Rack unit occupancy.
 *
 * A rack unit is not a single slot: two half-width switches share one U, and a
 * front-mounted patch panel and a rear-mounted PDU can sit at the same height
 * on opposite faces. Occupancy is therefore tracked as (unit, column, face)
 * cells, with the width fraction mapped onto six columns so halves and thirds
 * both divide evenly.
 */

const COLUMNS = 6;
const FACES = ["front", "rear"] as const;

const WIDTH_COLUMNS: Record<WidthFraction, [number, number]> = {
  full: [0, 6],
  "half-left": [0, 3],
  "half-right": [3, 6],
  "third-left": [0, 2],
  "third-center": [2, 4],
  "third-right": [4, 6],
};

/**
 * Which cells a device covers. Nothing here depends on how wide the hardware
 * is — a 19" server and a 10" switch bolted to the same rails cover the same
 * cells — so occupancy is built from this alone.
 */
export interface Footprint {
  uStart: number;
  uHeight: number;
  widthFraction: WidthFraction;
  face: DeviceFace;
}

export interface Placement extends Footprint {
  /**
   * Which width of rails the hardware is built for. Required rather than
   * optional on purpose: every helper below takes an `Omit<Placement, …>`, so
   * the compiler makes each call site say, and none can quietly skip the check.
   */
  mountWidth: MountWidth;
}

export interface PlacementCandidate extends Placement {
  /** Excluded from collision checks so a device can be dropped on itself. */
  deviceId?: string;
}

/**
 * Whether a device claims rack units.
 *
 * This is decided by how the device is mounted, not by what kind of device it
 * is: a tower PC bolted into a LackRack really does occupy those units, even
 * though the same tower on a desk does not. The device type's `consumesU` only
 * says whether it *can* be bolted to rails.
 *
 * A carried device is the deliberate exception. It claims nothing itself —
 * what it needs is reserved by its host, whose claim grows to cover it, so the
 * space is accounted for exactly once and attributed to the thing you can
 * actually see in the rack.
 */
export function consumesUnits(device: {
  mountStyle: string;
  parentDeviceId: string | null;
}): boolean {
  if (device.parentDeviceId) return false;
  return device.mountStyle === "rackmount";
}

/* -------------------------------------------------------------------------- */
/* Attachment                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * How many hosts may stack above a device.
 *
 * Three gets you a shelf in the rack, a Pi on the shelf, a HAT on the Pi and
 * one more board stacked on that — the deepest arrangement that still draws
 * legibly. Past it, what is being described is almost certainly a mistake
 * rather than somebody's actual hardware.
 */
export const MAX_ATTACH_DEPTH = 3;

export type AttachProblem = "self" | "cycle" | "too-deep" | "not-a-host";

/** The minimum a device has to be for the attachment rules to reason about it. */
export type AttachNode = Pick<LabDevice, "id" | "parentDeviceId" | "typeSlug">;

type Linked = Pick<AttachNode, "id" | "parentDeviceId">;

function childrenByParent(all: Linked[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const device of all) {
    if (!device.parentDeviceId) continue;
    const list = map.get(device.parentDeviceId) ?? [];
    list.push(device.id);
    map.set(device.parentDeviceId, list);
  }
  return map;
}

/**
 * Every device this one carries, at any depth.
 *
 * Walked with a visited set rather than trusting the shape of the data: this
 * runs on imported files, which can arrive with a cycle already in them.
 */
export function descendantIds(id: string, all: Linked[]): Set<string> {
  const childrenOf = childrenByParent(all);
  const found = new Set<string>();
  const queue = [...(childrenOf.get(id) ?? [])];

  while (queue.length > 0) {
    const next = queue.pop()!;
    if (found.has(next)) continue;
    found.add(next);
    queue.push(...(childrenOf.get(next) ?? []));
  }

  return found;
}

/** How many hosts sit above a device. Nothing hosted is 0. */
export function attachDepth(id: string, all: Linked[]): number {
  const byId = new Map(all.map((device) => [device.id, device]));
  const seen = new Set<string>([id]);

  let depth = 0;
  let current = byId.get(id)?.parentDeviceId ?? null;
  while (current && !seen.has(current)) {
    seen.add(current);
    depth += 1;
    current = byId.get(current)?.parentDeviceId ?? null;
  }

  return depth;
}

/** How many levels of hosted devices a device carries below it. A leaf is 0. */
function subtreeHeight(id: string, all: Linked[]): number {
  const childrenOf = childrenByParent(all);
  const seen = new Set<string>([id]);

  let height = 0;
  let level = childrenOf.get(id) ?? [];
  while (level.length > 0) {
    height += 1;
    const next: string[] = [];
    for (const childId of level) {
      if (seen.has(childId)) continue;
      seen.add(childId);
      next.push(...(childrenOf.get(childId) ?? []));
    }
    level = next;
  }

  return height;
}

/**
 * Whether a device may be mounted on a host.
 *
 * Refuses the three ways this goes wrong — mounting something on itself, on one
 * of its own children, or so deep the chain stops meaning anything — and the
 * one way it is simply not offered, a host that carries nothing. Detaching
 * (a null host) is always allowed.
 *
 * The child need not be in `all` yet: a device being created from the catalogue
 * has no row, no children and nothing to cycle through.
 */
export function checkAttachment(
  child: Pick<AttachNode, "id">,
  hostId: string | null,
  all: AttachNode[],
): { ok: boolean; problem?: AttachProblem; message?: string } {
  if (hostId == null) return { ok: true };

  if (hostId === child.id) {
    return {
      ok: false,
      problem: "self",
      message: "A device cannot be mounted on itself.",
    };
  }

  const host = all.find((device) => device.id === hostId);
  if (!host) {
    return {
      ok: false,
      problem: "not-a-host",
      message: "That host no longer exists.",
    };
  }

  if (!hostingOf(host.typeSlug)) {
    return {
      ok: false,
      problem: "not-a-host",
      message: `A ${deviceType(host.typeSlug).label.toLowerCase()} cannot carry other devices.`,
    };
  }

  if (descendantIds(child.id, all).has(hostId)) {
    return {
      ok: false,
      problem: "cycle",
      message: "That host is already mounted on this device.",
    };
  }

  if (attachDepth(hostId, all) + 1 + subtreeHeight(child.id, all) > MAX_ATTACH_DEPTH) {
    return {
      ok: false,
      problem: "too-deep",
      message: `Devices cannot be stacked more than ${MAX_ATTACH_DEPTH} deep.`,
    };
  }

  return { ok: true };
}

function facesOf(face: DeviceFace): readonly ("front" | "rear")[] {
  return face === "both" ? FACES : [face];
}

/** The cells a placement covers, for callers replaying occupancy by hand. */
export function placementCells(placement: Footprint): string[] {
  return cellsFor(placement);
}

function cellsFor(placement: Footprint): string[] {
  const [from, to] = WIDTH_COLUMNS[placement.widthFraction] ?? WIDTH_COLUMNS.full;
  const cells: string[] = [];
  for (let u = placement.uStart; u < placement.uStart + placement.uHeight; u++) {
    for (let col = from; col < to; col++) {
      for (const face of facesOf(placement.face)) {
        cells.push(`${u}:${col}:${face}`);
      }
    }
  }
  return cells;
}

export type OccupancyMap = Map<string, string>;

/** The minimum a device has to be for the placement rules to reason about it. */
export type PlacementNode = Pick<
  LabDevice,
  | "id"
  | "typeSlug"
  | "mountStyle"
  | "parentDeviceId"
  | "uStart"
  | "uHeight"
  | "widthFraction"
  | "mountWidth"
  | "face"
> & {
  children?: PlacementNode[];
  /** Only read for shelves, to tell whether contents share the shelf's unit. */
  specs?: LabDevice["specs"] | null;
};

/**
 * One flat list of devices, however the caller happened to hold them.
 *
 * A rack's `devices` are roots with children nested inside them, while the
 * editor works from an already-flattened list whose entries still carry those
 * same children. Walking and de-duplicating by id means both shapes give the
 * same answer, and a caller cannot quietly under-report by passing the wrong
 * one. Database rows have no `children` key at all, so the server paths fall
 * through untouched.
 */
function flatten(devices: PlacementNode[]): PlacementNode[] {
  const byId = new Map<string, PlacementNode>();
  const walk = (list: PlacementNode[]) => {
    for (const device of list) {
      if (byId.has(device.id)) continue;
      byId.set(device.id, device);
      if (device.children?.length) walk(device.children);
    }
  };
  walk(devices);
  return [...byId.values()];
}

/**
 * Whether a shelf's contents stand inside its own unit rather than above it.
 *
 * Absent means yes: most real shelves are a tray in the bottom of the space,
 * and a 5U UPS on one fills 5U, not 6U.
 */
export function sharesUnit(host: Pick<PlacementNode, "specs">): boolean {
  const specs = host.specs;
  return specs?.kind !== "shelf" || specs.sharesUnit !== false;
}

/**
 * The space a shelf's contents need, as drawn and as reserved.
 *
 * `band` is how tall the contents stand, measured from the shelf's floor —
 * its bottom edge when it shares its unit, its top edge otherwise. `extra` is
 * how much of that sits above the shelf's own plate, which is the figure the
 * occupancy map adds to the shelf's claim.
 */
export function shelfBand(
  host: Pick<PlacementNode, "uHeight" | "specs">,
  childHeights: number[],
): { band: number; extra: number; shared: boolean } {
  const band = Math.max(1, ...childHeights.map((h) => Math.max(1, h)));
  const shared = sharesUnit(host);
  const extra = shared ? Math.max(0, band - Math.max(1, host.uHeight)) : band;
  return { band, extra, shared };
}

/**
 * How much clear space above its own plate each host has to reserve.
 *
 * Only children drawn as their own chassis count. A HAT bolted to a Pi shares
 * the Pi's footprint — that is what makes it a badge rather than a box — so it
 * adds nothing, however many are stacked up.
 *
 * Every loaded shelf gets an entry, even a 0 one: a shelf sharing its unit
 * with something no taller than itself reserves nothing extra, but is still a
 * host, and `buildOccupancy` orders hosts first.
 */
export function shelfClearance(devices: PlacementNode[]): Map<string, number> {
  const all = flatten(devices);
  const byId = new Map(all.map((device) => [device.id, device]));
  const heights = new Map<string, number[]>();

  for (const device of all) {
    if (!device.parentDeviceId) continue;
    const host = byId.get(device.parentDeviceId);
    if (!host) continue;
    if (hostingOf(host.typeSlug)?.render !== "band") continue;

    const list = heights.get(host.id) ?? [];
    list.push(device.uHeight);
    heights.set(host.id, list);
  }

  const clearance = new Map<string, number>();
  for (const [id, list] of heights) {
    clearance.set(id, shelfBand(byId.get(id)!, list).extra);
  }
  return clearance;
}

/**
 * The units a device actually claims, including anything standing on it.
 *
 * Which units those are depends on how the rack counts. `cellsFor` claims a
 * numeric range, and only in a bottom-up rack does a higher number mean higher
 * off the floor — so the clearance above a shelf is the units *after* its own
 * in a bottom-up rack and the units *before* it in a top-down one. Reserving
 * `uHeight + clearance` in both would quietly hold the units under the shelf
 * in half the racks in the world.
 *
 * Null when the device claims nothing at all.
 */
export function claimFor(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  device: Pick<
    PlacementNode,
    | "mountStyle"
    | "parentDeviceId"
    | "uStart"
    | "uHeight"
    | "widthFraction"
    | "mountWidth"
    | "face"
  >,
  clearance = 0,
): Placement | null {
  if (!consumesUnits(device) || device.uStart == null) return null;

  const height = Math.max(1, device.uHeight) + clearance;
  const uStart =
    rack.uNumbering === "top-down" ? device.uStart - clearance : device.uStart;

  return {
    uStart,
    uHeight: height,
    widthFraction: device.widthFraction as WidthFraction,
    mountWidth: asMountWidth(device.mountWidth),
    face: device.face,
  };
}

/**
 * Maps every occupied cell to the id of the device occupying it.
 *
 * A host's claim covers its children, and is recorded under the *host's* id:
 * the shelf is the thing visible in the rack, so it is the thing a refusal
 * should name. That also means excluding one id excludes its whole subtree.
 */
export function buildOccupancy(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  devices: PlacementNode[],
  exclude?: string,
): OccupancyMap {
  const all = flatten(devices);
  const clearance = shelfClearance(all);
  const map: OccupancyMap = new Map();

  // Hosts first, so that where a host's reserved space overlaps a device that
  // is genuinely bolted in, the refusal names the bolted-in one.
  const order = [...all].sort((a, b) => {
    const aHost = clearance.has(a.id) ? 0 : 1;
    const bHost = clearance.has(b.id) ? 0 : 1;
    return aHost - bHost;
  });

  for (const device of order) {
    if (device.id === exclude) continue;

    const claim = claimFor(rack, device, clearance.get(device.id) ?? 0);
    if (!claim) continue;

    for (const cell of cellsFor(claim)) map.set(cell, device.id);
  }
  return map;
}

export type PlacementProblem =
  | "out-of-bounds"
  | "occupied"
  | "invalid-height"
  | "too-wide"
  | "not-rackable";

export interface PlacementResult {
  ok: boolean;
  problem?: PlacementProblem;
  /** Ids of the devices already sitting in the way. */
  collidesWith: string[];
  message?: string;
}

export function checkPlacement(
  rack: Pick<LabRack, "uHeight" | "formFactor">,
  occupancy: OccupancyMap,
  candidate: PlacementCandidate,
): PlacementResult {
  // A table has no rails to bolt anything to, so there is no such thing as a
  // position in it. Caught here rather than at each caller, because every path
  // that places a device runs through this one.
  if (!isRackKind(rack.formFactor)) {
    return {
      ok: false,
      problem: "not-rackable",
      collidesWith: [],
      message: `${rackFormFactor(rack.formFactor).label} has no rack units — things in it are not mounted at a position.`,
    };
  }

  if (candidate.uHeight < 1) {
    return {
      ok: false,
      problem: "invalid-height",
      collidesWith: [],
      message: "A rack-mounted device has to be at least 1U tall.",
    };
  }

  // Asked before anything about position, because a device that is too wide
  // is too wide at every unit. "That would hang off the rack" is true of a
  // 19" server aimed at the top of a short 10" rack, but it sends the user
  // hunting for a taller gap that was never going to help.
  if (!fitsRackWidth(candidate.mountWidth, rackMountWidth(rack.formFactor))) {
    return {
      ok: false,
      problem: "too-wide",
      collidesWith: [],
      message: tooWideMessage(candidate.mountWidth, rack.formFactor),
    };
  }

  if (
    candidate.uStart < 1 ||
    candidate.uStart + candidate.uHeight - 1 > rack.uHeight
  ) {
    return {
      ok: false,
      problem: "out-of-bounds",
      collidesWith: [],
      message: `That would hang off the rack — it only has ${rack.uHeight}U.`,
    };
  }

  const hits = new Set<string>();
  for (const cell of cellsFor(candidate)) {
    const occupant = occupancy.get(cell);
    if (occupant && occupant !== candidate.deviceId) hits.add(occupant);
  }

  if (hits.size > 0) {
    return {
      ok: false,
      problem: "occupied",
      collidesWith: [...hits],
      message:
        hits.size === 1
          ? "Something is already mounted there."
          : `${hits.size} devices are already mounted there.`,
    };
  }

  return { ok: true, collidesWith: [] };
}

/**
 * Names the devices standing in the way.
 *
 * "That position is taken" leaves the user hunting for what took it, so every
 * refusal — the server's, the drag preview's, the tooltip on a full unit —
 * points at something by name. Shared so those three cannot drift apart.
 */
export function describeBlockers(
  ids: string[],
  devices: Pick<LabDevice, "id" | "name" | "uStart">[],
): string | null {
  const blockers = ids.flatMap((id) => {
    const hit = devices.find((device) => device.id === id);
    return hit ? [hit] : [];
  });

  const [first, ...rest] = blockers;
  if (!first) return null;
  if (rest.length === 0) return `${first.name} is already at U${first.uStart}`;
  return (
    `${first.name} and ${rest.length} other` +
    `${rest.length > 1 ? "s are" : " is"} already in the way`
  );
}

/** Every device occupying any cell of a unit, on either face. */
export function occupantsAt(occupancy: OccupancyMap, uStart: number): string[] {
  const ids = new Set<string>();
  for (let col = 0; col < COLUMNS; col++) {
    for (const face of FACES) {
      const id = occupancy.get(`${uStart}:${col}:${face}`);
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

/**
 * Whether anything at all could still be mounted at a unit.
 *
 * Deliberately weaker than "is a full-width, both-faces device welcome here":
 * a unit holding only a rear-only PDU, or only a half-width switch, still has
 * room, and the editor has to keep offering it. What actually fits is then
 * `addFaceAt`'s problem, asked per device.
 */
export function hasRoomAt(occupancy: OccupancyMap, uStart: number): boolean {
  for (let col = 0; col < COLUMNS; col++) {
    for (const face of FACES) {
      if (!occupancy.has(`${uStart}:${col}:${face}`)) return true;
    }
  }
  return false;
}

/**
 * The face a device added at this unit should be mounted on.
 *
 * `both` whenever the whole unit is free, because a full-depth device is what
 * almost everything is. Failing that, the one face that still has room —
 * preferring the face being looked at, so adding from the front of the rack
 * puts the device on the front. Null when it will not go there at all.
 */
export function addFaceAt(
  rack: Pick<LabRack, "uHeight" | "formFactor">,
  occupancy: OccupancyMap,
  uStart: number,
  placement: Omit<Placement, "uStart" | "face">,
  preferred: "front" | "rear" = "front",
): DeviceFace | null {
  const order: DeviceFace[] = [
    "both",
    preferred,
    preferred === "front" ? "rear" : "front",
  ];

  for (const face of order) {
    if (checkPlacement(rack, occupancy, { ...placement, uStart, face }).ok) {
      return face;
    }
  }
  return null;
}

/**
 * Finds the lowest free run tall enough for a device, which is what the editor
 * uses to place a newly dropped item sensibly instead of at U1.
 */
export function findFreeRun(
  rack: Pick<LabRack, "uHeight" | "formFactor">,
  occupancy: OccupancyMap,
  placement: Omit<Placement, "uStart">,
  options: { from?: number; preferHigh?: boolean } = {},
): number | null {
  const start = options.from ?? 1;
  const candidates: number[] = [];
  for (let u = start; u <= rack.uHeight - placement.uHeight + 1; u++) {
    candidates.push(u);
  }
  if (options.preferHigh) candidates.reverse();

  for (const uStart of candidates) {
    const result = checkPlacement(rack, occupancy, { ...placement, uStart });
    if (result.ok) return uStart;
  }
  return null;
}

/**
 * The tallest device that would fit anchored at `uStart`, or 0 if nothing
 * fits there at all.
 *
 * The editor asks this before offering the catalogue: clicking a single free
 * unit under a 2U server has to stop offering 2U servers, and the notice above
 * the palette needs a number to put in "1U free here".
 */
export function freeRunAt(
  rack: Pick<LabRack, "uHeight" | "formFactor">,
  occupancy: OccupancyMap,
  uStart: number,
  placement: Omit<Placement, "uStart" | "uHeight">,
): number {
  let fits = 0;
  for (let uHeight = 1; uHeight <= rack.uHeight - uStart + 1; uHeight++) {
    if (!checkPlacement(rack, occupancy, { ...placement, uStart, uHeight }).ok) {
      break;
    }
    fits = uHeight;
  }
  return fits;
}

/**
 * Snaps a pointer offset to the nearest rack unit. `offsetU` is how far the
 * top of the dragged device is from the top of the rack, in fractional units.
 */
export function snapToUnit(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  offsetU: number,
  deviceHeight: number,
): number {
  const fromTop = Math.round(offsetU);
  const clamped = Math.max(0, Math.min(rack.uHeight - deviceHeight, fromTop));
  return topOffsetToUStart(rack, clamped, deviceHeight);
}

/* -------------------------------------------------------------------------- */
/* Numbering                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Converts a device's rack-unit position into how many units sit above it.
 * Racks usually number upward from the bottom, but some number down from the
 * top, and the renderer only ever wants a distance from the top.
 */
export function uStartToTopOffset(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  uStart: number,
  uHeight: number,
): number {
  if (rack.uNumbering === "top-down") return uStart - 1;
  return rack.uHeight - (uStart + uHeight - 1);
}

export function topOffsetToUStart(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  topOffset: number,
  uHeight: number,
): number {
  if (rack.uNumbering === "top-down") return topOffset + 1;
  return rack.uHeight - topOffset - uHeight + 1;
}

/** The label drawn on the rail beside a given row, counting from the top. */
export function railLabel(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  rowFromTop: number,
): number {
  return rack.uNumbering === "top-down"
    ? rowFromTop + 1
    : rack.uHeight - rowFromTop;
}

/** Percentage bounds of a width fraction, for absolute positioning. */
export function widthBounds(fraction: WidthFraction): {
  left: number;
  width: number;
} {
  const [from, to] = WIDTH_COLUMNS[fraction] ?? WIDTH_COLUMNS.full;
  return {
    left: (from / COLUMNS) * 100,
    width: ((to - from) / COLUMNS) * 100,
  };
}

/** Where a mounted device is drawn inside the rack body. */
export interface DeviceBox {
  /** Pixels from the top of the rack body. */
  top: number;
  height: number;
  /** Percentages of the body width, which is what the rails scale with. */
  leftPct: number;
  widthPct: number;
}

/**
 * The box a device occupies in the rack body — `uStartToTopOffset` and
 * `widthBounds` composed, with the unit height applied.
 *
 * Shared because two things need it and they must not disagree: the editor
 * draws devices with it, and a drag hit-tests a pointer against it to decide
 * whether it is over a device that could carry what is being dragged. Null for
 * anything that is not on the rails, which has no box at all.
 */
export function deviceBox(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  device: Pick<LabDevice, "uStart" | "uHeight" | "widthFraction">,
  uPx: number,
): DeviceBox | null {
  if (device.uStart == null) return null;
  const bounds = widthBounds(asWidthFraction(device.widthFraction));
  return {
    top: uStartToTopOffset(rack, device.uStart, device.uHeight) * uPx,
    height: device.uHeight * uPx,
    leftPct: bounds.left,
    widthPct: bounds.width,
  };
}

/**
 * How many units of a rack are in use, for the capacity readout.
 *
 * Counts what is actually unavailable rather than what is bolted in, so the
 * unit a shelf is holding open for the NAS standing on it reads as used —
 * because it is.
 */
export function usedUnits(
  rack: Pick<LabRack, "uHeight" | "uNumbering">,
  devices: PlacementNode[],
): number {
  const clearance = shelfClearance(devices);
  const seen = new Set<number>();

  for (const device of flatten(devices)) {
    const claim = claimFor(rack, device, clearance.get(device.id) ?? 0);
    if (!claim) continue;
    for (let u = claim.uStart; u < claim.uStart + claim.uHeight; u++) {
      if (u >= 1 && u <= rack.uHeight) seen.add(u);
    }
  }
  return seen.size;
}
