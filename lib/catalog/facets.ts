import type { CatalogModel } from "./schema";
import {
  DEVICE_GROUP_LABELS,
  DEVICE_GROUP_ORDER,
  deviceType,
  type DeviceTypeDef,
} from "@/lib/specs/deviceTypes";
import {
  MOUNT_WIDTHS,
  MOUNT_WIDTH_LABELS,
  type MountWidth,
} from "@/lib/specs/mountWidth";
import { formatSpeed, isNetworkPortKind } from "@/lib/specs/common";

/**
 * The palette's facet registry.
 *
 * Searching by name only works if you already know the name. Two hundred models
 * in, the useful question is "a 1U managed switch with 10G uplinks", which no
 * amount of substring matching answers. These are the questions the palette can
 * ask instead, and the order of this array is the order they are asked in.
 *
 * Every facet is one entry. There is no per-device-type table of "which filters
 * apply to a switch", because that table would be a second source of truth about
 * the catalogue and would start drifting the day somebody adds a field. Instead
 * a facet reads a model and says what values it has; a facet with nothing to say
 * about a model returns nothing, and `openFacets` in `paletteFilter.ts` only
 * offers a facet when the models actually in front of you disagree about it. So
 * "relevant to a switch" is arithmetic over the catalogue rather than an opinion
 * kept in a list.
 */

export interface FacetDef {
  /** Stable id. Also the DOM id suffix and the key in `FacetChoices`. */
  id: string;
  /** What the control says before anything is picked. */
  label: string;
  /**
   * The values this model has for the facet.
   *
   * Empty means the model cannot answer, which excludes it once the facet is
   * picked — unknown is not a match. It is also how a facet says "not my
   * question": a CPU facet returns nothing for a switch, so nothing anywhere
   * has to enumerate which types a facet belongs to.
   */
  of: (model: CatalogModel) => string[];
  /**
   * The same question asked of a bare device type, or absent when it cannot
   * honestly be asked — which is the default, and means this facet never hides
   * a blank-start tile. See `allowsDeviceType`.
   */
  ofType?: (type: DeviceTypeDef) => string[];
  /** Option and chip wording for a raw value. */
  labelOf: (value: string) => string;
  /** Ascending sort key. Omitted sorts by label. */
  sortOf?: (value: string) => number;
  /** Facets that must already be answered before this one is offered. */
  requires?: readonly string[];
}

/**
 * How many unanswered facets are offered at once.
 *
 * The palette column is 16rem wide and capped at 36rem tall, and a switch can
 * light up seven facets at once — which would leave no room for the list they
 * are narrowing. Answering one collapses it into a chip and the next surfaces,
 * so the ceiling costs nothing but the order of this file's entries.
 */
export const MAX_OPEN_FACETS = 4;

/** Keeps the literal id for `FacetId` while still type-checking the entry. */
function facet<const Id extends string>(
  def: FacetDef & { id: Id },
): FacetDef & { id: Id } {
  return def;
}

/* -------------------------------------------------------------------------- */
/* Bands                                                                      */
/* -------------------------------------------------------------------------- */

export interface Band {
  id: string;
  label: string;
  /** Inclusive. */
  min: number;
  /** Exclusive. Omitted means open-ended. */
  max?: number;
}

/** The band a value falls in, or null when it falls outside every band. */
export function bandOf(bands: readonly Band[], value: number): string | null {
  for (const band of bands) {
    if (value >= band.min && (band.max == null || value < band.max)) {
      return band.id;
    }
  }
  return null;
}

/**
 * A facet over a number too finely spread to offer one option per value.
 *
 * Only worth reaching for when the distinct values run into the dozens. Where
 * there are five of them and each means something — rack units, link speed —
 * banding invents a distinction the data does not have, so those stay discrete.
 */
export function bandedFacet<const Id extends string>(
  base: { id: Id; label: string; requires?: readonly string[] },
  bands: readonly Band[],
  read: (model: CatalogModel) => number | null,
): FacetDef & { id: Id } {
  const labels = new Map(bands.map((band) => [band.id, band.label]));
  const order = new Map(bands.map((band, index) => [band.id, index]));

  return facet({
    ...base,
    of: (model) => {
      const value = read(model);
      if (value == null) return [];
      const band = bandOf(bands, value);
      return band ? [band] : [];
    },
    labelOf: (value) => labels.get(value) ?? value,
    sortOf: (value) => order.get(value) ?? bands.length,
  });
}

/* -------------------------------------------------------------------------- */
/* Readers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The fastest network port the model declares, in Mbps.
 *
 * Deliberately not restricted to networking gear: "show me the 10G machines" is
 * as reasonable a question about a stack of servers as about a stack of
 * switches, and `isNetworkPortKind` is already the shared answer to which ports
 * count. A model with no network ports at all simply cannot answer.
 */
function topLinkMbps(model: CatalogModel): number | null {
  let top = 0;
  for (const port of model.ports) {
    if (!isNetworkPortKind(port.kind)) continue;
    if (port.speedMbps != null && port.speedMbps > top) top = port.speedMbps;
  }
  return top > 0 ? top : null;
}

/**
 * How many network ports the model has, for networking gear only.
 *
 * A server's four onboard NICs are not the same fact as a switch's forty-eight
 * ports, and lumping them into one question would make both answers useless.
 */
function networkPortCount(model: CatalogModel): number | null {
  if (model.defaultSpecs?.kind !== "network") return null;
  let total = 0;
  for (const port of model.ports) {
    if (isNetworkPortKind(port.kind)) total += port.count;
  }
  return total > 0 ? total : null;
}

/* -------------------------------------------------------------------------- */
/* Wording for spec enums that carry no labels of their own                   */
/* -------------------------------------------------------------------------- */

const MANAGED_LABELS: Record<string, string> = {
  unmanaged: "Unmanaged",
  smart: "Smart",
  managed: "Managed",
  l3: "Layer 3",
};

const MANAGED_ORDER = ["unmanaged", "smart", "managed", "l3"];

const PDU_STYLE_LABELS: Record<string, string> = {
  basic: "Basic",
  metered: "Metered",
  switched: "Switched",
  ats: "Automatic transfer",
  "power-strip": "Power strip",
};

const PATCH_PANEL_STYLE_LABELS: Record<string, string> = {
  fixed: "Fixed",
  keystone: "Keystone",
  fiber: "Fibre",
};

/** 1 – 58 ports across the catalogue, which is far too fine to list. */
const PORT_COUNT_BANDS: readonly Band[] = [
  { id: "1-8", label: "Up to 8 ports", min: 1, max: 9 },
  { id: "9-16", label: "9 to 16 ports", min: 9, max: 17 },
  { id: "17-24", label: "17 to 24 ports", min: 17, max: 25 },
  { id: "25-48", label: "25 to 48 ports", min: 25, max: 49 },
  { id: "49-up", label: "49 ports or more", min: 49 },
];

/* -------------------------------------------------------------------------- */
/* The registry                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Ordered widest question first. The array order *is* the disclosure order, so
 * there is no companion ORDER constant that could disagree with it.
 *
 * The type-specific facets sit above Vendor and Mount width on purpose. They
 * are the payoff of having said what you are looking for, and burying them
 * under two questions that apply to everything would mean the drill-down never
 * reached them within `MAX_OPEN_FACETS`.
 *
 * Deliberately absent, because the catalogue cannot support them yet — recorded
 * here so each reads as a decision rather than an oversight:
 *
 *  - **PoE.** `poeBudgetW` is set on 8 of 36 network models, and the port
 *    templates are worse: 11 of 436 port groups name a PoE mode. Filtering by
 *    it would quietly drop two dozen switches that do support it.
 *  - **UPS topology.** Every UPS in the catalogue is `line-interactive`. A
 *    facet with one value narrows nothing; `openFacets` would hide it anyway.
 *  - **Total RAM and total storage.** `totalRamGb` and `totalStorageTb` would
 *    read cleanly, but `defaultSpecs` is one *typical* configuration rather
 *    than what the machine can take. Filtering second-hand servers by a sample
 *    build's memory would be confidently wrong.
 *  - **Disk-shelf bays, KVM style, monitor size.** Two, two and one model.
 */
export const PALETTE_FACETS = [
  facet({
    id: "category",
    label: "Category",
    of: (model) => [deviceType(model.typeSlug).group],
    ofType: (type) => [type.group],
    labelOf: (value) =>
      DEVICE_GROUP_LABELS[value as DeviceTypeDef["group"]] ?? value,
    sortOf: (value) =>
      DEVICE_GROUP_ORDER.indexOf(value as DeviceTypeDef["group"]),
  }),

  facet({
    id: "type",
    label: "Device type",
    requires: ["category"],
    of: (model) => [model.typeSlug],
    ofType: (type) => [type.slug],
    labelOf: (value) => deviceType(value).label,
  }),

  facet({
    id: "ru",
    label: "RU height",
    requires: ["type"],
    of: (model) => [String(model.uHeight)],
    // 0U is not a height, it is the absence of one — a desktop box or a bare
    // board that never claims a unit.
    labelOf: (value) => (value === "0" ? "No rack unit" : `${value}U`),
    sortOf: Number,
  }),

  facet({
    id: "cpuBrand",
    label: "CPU brand",
    requires: ["category"],
    of: (model) => {
      const specs = model.defaultSpecs;
      if (specs?.kind !== "compute") return [];
      return specs.cpu?.brand ? [specs.cpu.brand] : [];
    },
    labelOf: (value) => value,
  }),

  facet({
    id: "managed",
    label: "Management",
    requires: ["category"],
    of: (model) => {
      const specs = model.defaultSpecs;
      if (specs?.kind !== "network") return [];
      return specs.managed ? [specs.managed] : [];
    },
    labelOf: (value) => MANAGED_LABELS[value] ?? value,
    sortOf: (value) => MANAGED_ORDER.indexOf(value),
  }),

  facet({
    id: "linkSpeed",
    label: "Link speed",
    requires: ["category"],
    of: (model) => {
      const mbps = topLinkMbps(model);
      return mbps == null ? [] : [String(mbps)];
    },
    labelOf: (value) => formatSpeed(Number(value)),
    sortOf: Number,
  }),

  bandedFacet(
    { id: "portCount", label: "Port count", requires: ["category"] },
    PORT_COUNT_BANDS,
    networkPortCount,
  ),

  facet({
    id: "fanless",
    label: "Cooling",
    requires: ["category"],
    // One-sided on purpose. "Silent gear" is a real thing to search for; the
    // opposite is not, and exactly one model in the catalogue says `false`
    // rather than leaving it unsaid.
    of: (model) => {
      const specs = model.defaultSpecs;
      if (specs?.kind !== "network") return [];
      return specs.fanless === true ? ["yes"] : [];
    },
    labelOf: () => "Fanless",
  }),

  facet({
    id: "pduStyle",
    label: "PDU style",
    requires: ["category"],
    of: (model) => {
      const specs = model.defaultSpecs;
      if (specs?.kind !== "pdu") return [];
      return specs.style ? [specs.style] : [];
    },
    labelOf: (value) => PDU_STYLE_LABELS[value] ?? value,
  }),

  facet({
    id: "panelStyle",
    label: "Panel style",
    requires: ["category"],
    of: (model) => {
      const specs = model.defaultSpecs;
      if (specs?.kind !== "patch-panel") return [];
      return [specs.style];
    },
    labelOf: (value) => PATCH_PANEL_STYLE_LABELS[value] ?? value,
  }),

  facet({
    id: "vendor",
    label: "Vendor",
    requires: ["category"],
    of: (model) => [model.vendor],
    labelOf: (value) => value,
  }),

  facet({
    id: "mountWidth",
    label: "Mount width",
    requires: ["category"],
    // Not pruned against the rack being edited, even though `blocks` already
    // greys out what is too wide for it. What a model becomes once it is in a
    // rack is the server's rule, and a facet that quietly meant something
    // different in a 10" rack than in a location would be worse than a greyed
    // row with a tooltip explaining itself.
    of: (model) => [model.mountWidth],
    labelOf: (value) => MOUNT_WIDTH_LABELS[value as MountWidth] ?? value,
    sortOf: (value) => MOUNT_WIDTHS.indexOf(value as MountWidth),
  }),
];

/** Every facet id, as a union of literals. */
export type FacetId = (typeof PALETTE_FACETS)[number]["id"];

const BY_ID = new Map<string, FacetDef>(
  PALETTE_FACETS.map((def) => [def.id, def]),
);

export function facetDef(id: FacetId): FacetDef {
  // Non-null because `FacetId` is derived from the array this map was built
  // from, so every id in the type is a key in the map.
  return BY_ID.get(id)!;
}

export function isFacetId(value: string): value is FacetId {
  return BY_ID.has(value);
}
