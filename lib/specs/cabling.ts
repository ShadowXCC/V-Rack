import { z } from "zod";
import { isCloudType } from "./deviceTypes";

/**
 * What plugs into what.
 *
 * Every connector a port can have and every cable that can run between two of
 * them, with the rules that decide whether a given cable fits a given pair of
 * ports. The config tool filters with these and the server enforces them, so
 * there is exactly one answer to "can this go here?".
 *
 * Pure data and pure functions: this is imported by client components, server
 * actions and tests alike.
 */

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */

export const CABLE_CATEGORIES = ["network", "power", "display", "other"] as const;
export type CableCategory = (typeof CABLE_CATEGORIES)[number];

export const CABLE_CATEGORY_INFO: Record<
  CableCategory,
  {
    label: string;
    icon: "network" | "power" | "monitor" | "cable";
    /** CSS custom property for the category's swatch in legends. */
    color: string;
    blurb: string;
  }
> = {
  network: {
    label: "Networking",
    icon: "network",
    color: "--vr-cable-copper",
    blurb: "Copper, fiber and Wi-Fi.",
  },
  power: {
    label: "Power",
    icon: "power",
    color: "--vr-cable-power",
    blurb: "Cords and bricks, from outlet to inlet.",
  },
  display: {
    label: "Display",
    icon: "monitor",
    color: "--vr-cable-display",
    blurb: "HDMI, DisplayPort, DVI and VGA.",
  },
  other: {
    label: "Other",
    icon: "cable",
    color: "--vr-cable-other",
    blurb: "USB, serial, SAS, tunnels and the rest.",
  },
};

export function isCableCategory(value: string): value is CableCategory {
  return (CABLE_CATEGORIES as readonly string[]).includes(value);
}

/* -------------------------------------------------------------------------- */
/* Ports                                                                      */
/* -------------------------------------------------------------------------- */

export const PORT_KINDS = [
  "rj45",
  "punch-down",
  "sfp",
  "sfp+",
  "sfp28",
  "qsfp+",
  "qsfp28",
  "qsfp-dd",
  "lc",
  "sc",
  "st",
  "bnc",
  "wifi",
  "c13",
  "c14",
  "c19",
  "c20",
  "nema-5-15",
  "nema-5-20",
  "nema-5-15p",
  "nema-5-20p",
  "dc-barrel",
  "hdmi",
  "displayport",
  "mini-dp",
  "dvi",
  "vga",
  "usb-a",
  "usb-c",
  "thunderbolt",
  "serial-db9",
  "serial-rj45",
  "sff-8088",
  "sff-8644",
  "tunnel",
  "other",
] as const;

export type PortKind = (typeof PORT_KINDS)[number];

/**
 * What a cable end actually meets.
 *
 * Several kinds share a family where one cable reaches them all: SFP, SFP+ and
 * SFP28 are one cage, LC and SC are both fiber, a mini-DP takes the same
 * cable as a full-size one with a different plug on the end.
 */
export type PortFamily =
  | "twisted-pair"
  | "punch-down"
  | "sfp-cage"
  | "qsfp-cage"
  | "fiber"
  | "coax"
  | "wifi"
  | "outlet"
  | "inlet"
  | "dc-inlet"
  | "hdmi"
  | "displayport"
  | "dvi"
  | "vga"
  | "usb"
  | "thunderbolt"
  | "serial"
  | "sas"
  | "tunnel"
  | "other";

export interface PortKindDef {
  label: string;
  category: CableCategory;
  family: PortFamily;
}

export const PORT_KIND_DEFS: Record<PortKind, PortKindDef> = {
  rj45: { label: "RJ45", category: "network", family: "twisted-pair" },
  "punch-down": { label: "Punch-down", category: "network", family: "punch-down" },
  sfp: { label: "SFP", category: "network", family: "sfp-cage" },
  "sfp+": { label: "SFP+", category: "network", family: "sfp-cage" },
  sfp28: { label: "SFP28", category: "network", family: "sfp-cage" },
  "qsfp+": { label: "QSFP+", category: "network", family: "qsfp-cage" },
  qsfp28: { label: "QSFP28", category: "network", family: "qsfp-cage" },
  "qsfp-dd": { label: "QSFP-DD", category: "network", family: "qsfp-cage" },
  lc: { label: "LC", category: "network", family: "fiber" },
  sc: { label: "SC", category: "network", family: "fiber" },
  st: { label: "ST", category: "network", family: "fiber" },
  bnc: { label: "BNC", category: "network", family: "coax" },
  wifi: { label: "Wi-Fi radio", category: "network", family: "wifi" },
  c13: { label: "C13 outlet", category: "power", family: "outlet" },
  c14: { label: "C14 inlet", category: "power", family: "inlet" },
  c19: { label: "C19 outlet", category: "power", family: "outlet" },
  c20: { label: "C20 inlet", category: "power", family: "inlet" },
  "nema-5-15": { label: "NEMA 5-15 outlet", category: "power", family: "outlet" },
  "nema-5-20": { label: "NEMA 5-20 outlet", category: "power", family: "outlet" },
  "nema-5-15p": { label: "NEMA 5-15 plug", category: "power", family: "inlet" },
  "nema-5-20p": { label: "NEMA 5-20 plug", category: "power", family: "inlet" },
  "dc-barrel": { label: "DC barrel", category: "power", family: "dc-inlet" },
  hdmi: { label: "HDMI", category: "display", family: "hdmi" },
  displayport: { label: "DisplayPort", category: "display", family: "displayport" },
  "mini-dp": { label: "Mini DisplayPort", category: "display", family: "displayport" },
  dvi: { label: "DVI", category: "display", family: "dvi" },
  vga: { label: "VGA", category: "display", family: "vga" },
  "usb-a": { label: "USB-A", category: "other", family: "usb" },
  "usb-c": { label: "USB-C", category: "other", family: "usb" },
  thunderbolt: { label: "Thunderbolt", category: "other", family: "thunderbolt" },
  "serial-db9": { label: "Serial (DB9)", category: "other", family: "serial" },
  "serial-rj45": { label: "Serial (RJ45)", category: "other", family: "serial" },
  "sff-8088": { label: "Mini-SAS (SFF-8088)", category: "other", family: "sas" },
  "sff-8644": { label: "Mini-SAS HD (SFF-8644)", category: "other", family: "sas" },
  tunnel: { label: "Tunnel", category: "other", family: "tunnel" },
  other: { label: "Other", category: "other", family: "other" },
};

export function isPortKind(value: string): value is PortKind {
  return value in PORT_KIND_DEFS;
}

/** Old rows can hold any string; anything unrecognised is treated as "other". */
export function portKindDef(kind: string): PortKindDef {
  return isPortKind(kind) ? PORT_KIND_DEFS[kind] : PORT_KIND_DEFS.other;
}

export function portCategory(kind: string): CableCategory {
  return portKindDef(kind).category;
}

export function portKindLabel(kind: string): string {
  return isPortKind(kind) ? PORT_KIND_DEFS[kind].label : kind;
}

export function portKindsIn(category: CableCategory): PortKind[] {
  return PORT_KINDS.filter((k) => PORT_KIND_DEFS[k].category === category);
}

/**
 * Device types whose Wi-Fi radio serves clients rather than joining one.
 *
 * Their radio takes any number of links; everyone else's takes one, since a
 * client is associated with one access point at a time.
 */
const WIFI_HOST_TYPES = new Set(["access-point", "router", "firewall", "network-other"]);

/** How many cables a port can hold at once. */
export function portCapacity(kind: string, deviceTypeSlug: string): number {
  if (kind === "wifi" && WIFI_HOST_TYPES.has(deviceTypeSlug)) return Infinity;
  // One WireGuard interface has as many peers as you give it.
  if (portKindDef(kind).family === "tunnel") return Infinity;
  return 1;
}

/**
 * Whether a device of this type can have a port of this kind.
 *
 * A cloud service has no jacks at all: a tunnel is the only thing that
 * reaches it. Hardware can have anything, a tunnel included.
 */
export function portKindFits(kind: string, deviceTypeSlug: string): boolean {
  return !isCloudType(deviceTypeSlug) || portKindDef(kind).family === "tunnel";
}

/** Whether a port is something you could point at on the chassis. */
export function hasJack(kind: string): boolean {
  const family = portKindDef(kind).family;
  return family !== "wifi" && family !== "tunnel";
}

/* -------------------------------------------------------------------------- */
/* Cable details                                                              */
/* -------------------------------------------------------------------------- */

const VERSIONS = {
  hdmi: ["1.4", "2.0", "2.1"],
  displayport: ["1.2", "1.4", "2.0", "2.1"],
  usb: ["2.0", "3.2 Gen 1", "3.2 Gen 2", "3.2 Gen 2x2", "USB4"],
  thunderbolt: ["3", "4", "5"],
} as const;

/**
 * Everything a cable records beyond the common fields.
 *
 * One flat object for every type, because each type uses only two or three
 * of these. `detailsFor` drops whatever the type does not use, so switching a
 * run from fiber to copper cannot leave a stale strand count behind.
 */
export const cableDetailsSchema = z.object({
  shielding: z.enum(["utp", "ftp", "stp", "sftp"]).optional(),
  strands: z.enum(["duplex", "simplex"]).optional(),
  band: z.enum(["2.4", "5", "6"]).optional(),
  wifiStandard: z.enum(["4", "5", "6", "6e", "7"]).optional(),
  gauge: z.enum(["18", "16", "14", "12"]).optional(),
  wattage: z.number().positive().max(2000).optional(),
  version: z.string().trim().max(20).optional(),
  dviLink: z.enum(["single", "dual"]).optional(),
  wiring: z.enum(["straight", "null-modem", "rollover"]).optional(),
  protocol: z
    .enum([
      "wireguard",
      "ipsec",
      "openvpn",
      "tailscale",
      "zerotier",
      "cloudflare",
      "gre",
      "ssh",
      "other",
    ])
    .optional(),
});

export type CableDetails = z.infer<typeof cableDetailsSchema>;

/** Details read from a file or an old row: whatever does not parse is dropped. */
export function parseDetails(raw: unknown): CableDetails {
  const parsed = cableDetailsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : {};
}
export type DetailKey = keyof CableDetails;

export interface DetailFieldDef {
  key: DetailKey;
  label: string;
  /** A select. Absent means a number input. */
  options?: readonly { value: string; label: string }[];
  unit?: string;
}

const opts = (pairs: readonly (readonly [string, string])[]) =>
  pairs.map(([value, label]) => ({ value, label }));

const versionField = (label: string, values: readonly string[]): DetailFieldDef => ({
  key: "version",
  label,
  options: values.map((v) => ({ value: v, label: v })),
});

const FIELD = {
  shielding: {
    key: "shielding",
    label: "Shielding",
    options: opts([
      ["utp", "U/UTP"],
      ["ftp", "F/UTP"],
      ["stp", "U/FTP"],
      ["sftp", "S/FTP"],
    ]),
  },
  strands: {
    key: "strands",
    label: "Strands",
    options: opts([
      ["duplex", "Duplex"],
      ["simplex", "Simplex"],
    ]),
  },
  band: {
    key: "band",
    label: "Band",
    options: opts([
      ["2.4", "2.4 GHz"],
      ["5", "5 GHz"],
      ["6", "6 GHz"],
    ]),
  },
  wifiStandard: {
    key: "wifiStandard",
    label: "Standard",
    options: opts([
      ["4", "Wi-Fi 4"],
      ["5", "Wi-Fi 5"],
      ["6", "Wi-Fi 6"],
      ["6e", "Wi-Fi 6E"],
      ["7", "Wi-Fi 7"],
    ]),
  },
  gauge: {
    key: "gauge",
    label: "Gauge",
    options: opts([
      ["18", "18 AWG"],
      ["16", "16 AWG"],
      ["14", "14 AWG"],
      ["12", "12 AWG"],
    ]),
  },
  wattage: { key: "wattage", label: "Output", unit: "W" },
  dviLink: {
    key: "dviLink",
    label: "Link",
    options: opts([
      ["single", "Single link"],
      ["dual", "Dual link"],
    ]),
  },
  wiring: {
    key: "wiring",
    label: "Wiring",
    options: opts([
      ["straight", "Straight"],
      ["null-modem", "Null modem"],
      ["rollover", "Rollover"],
    ]),
  },
  protocol: {
    key: "protocol",
    label: "Protocol",
    options: opts([
      ["wireguard", "WireGuard"],
      ["ipsec", "IPsec"],
      ["openvpn", "OpenVPN"],
      ["tailscale", "Tailscale"],
      ["zerotier", "ZeroTier"],
      ["cloudflare", "Cloudflare Tunnel"],
      ["gre", "GRE"],
      ["ssh", "SSH"],
      ["other", "Other"],
    ]),
  },
} satisfies Record<string, DetailFieldDef>;

/* -------------------------------------------------------------------------- */
/* Cable types                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Cable type slugs, stored in `cables.medium`.
 *
 * The slugs that existed before categories did keep their meaning, so old
 * rows and old lab files read the same as they always have.
 */
export const CABLE_TYPES = [
  "cat5e",
  "cat6",
  "cat6a",
  "cat7",
  "cat8",
  "dac",
  "aoc",
  "fiber-om3",
  "fiber-om4",
  "fiber-os2",
  "coax",
  "wireless",
  "power",
  "dc",
  "hdmi",
  "displayport",
  "dvi",
  "vga",
  "usb",
  "thunderbolt",
  "serial",
  "usb-console",
  "sas",
  "tunnel",
  "other",
] as const;

export type CableType = (typeof CABLE_TYPES)[number];

/** One end of a prospective cable, as the rules see it. */
export interface CableEnd {
  kind: string;
  deviceTypeSlug: string;
  adapter?: string | null;
}

/** An end after any adapter on it has been taken into account. */
interface EndView {
  kind: string;
  family: PortFamily;
  deviceTypeSlug: string;
}

export interface CableTypeDef {
  label: string;
  category: CableCategory;
  /** Whether one end, on its own, can take this cable. */
  accepts: (end: EndView) => boolean;
  /** Rules about the two ends together. Returns why not, or null. */
  pair?: (a: EndView, b: EndView) => string | null;
  fields: readonly DetailFieldDef[];
  /** The kind "+ Add port" suggests for this cable. */
  defaultKind: PortKind;
  /** Drawn dashed: power, and anything that is not a physical run. */
  dashed?: boolean;
  /** CSS custom property it is drawn in. */
  color: string;
}

const inFamily =
  (...families: PortFamily[]) =>
  (end: EndView) =>
    families.includes(end.family);

const CAGES: PortFamily[] = ["sfp-cage", "qsfp-cage"];

const copper = (label: string): CableTypeDef => ({
  label,
  category: "network",
  // A cage takes copper through an RJ45 transceiver, which is assumed.
  accepts: inFamily("twisted-pair", "punch-down", ...CAGES),
  fields: [FIELD.shielding],
  defaultKind: "rj45",
  color: "--vr-cable-copper",
});

const fiber = (label: string): CableTypeDef => ({
  label,
  category: "network",
  // A cage takes fiber through an optic, which is assumed.
  accepts: inFamily("fiber", ...CAGES),
  fields: [FIELD.strands],
  defaultKind: "lc",
  color: "--vr-cable-fiber",
});

const direct = (label: string): CableTypeDef => ({
  label,
  category: "network",
  accepts: inFamily(...CAGES),
  pair: (a, b) =>
    a.family === b.family ? null : `${label} can't join QSFP to SFP. Add a QSA.`,
  fields: [],
  defaultKind: "sfp+",
  color: "--vr-cable-dac",
});

const same = (
  label: string,
  category: CableCategory,
  family: PortFamily,
  defaultKind: PortKind,
  fields: readonly DetailFieldDef[] = [],
): CableTypeDef => ({
  label,
  category,
  accepts: inFamily(family),
  fields,
  defaultKind,
  color: category === "display" ? "--vr-cable-display" : "--vr-cable-other",
});

export const CABLE_TYPE_DEFS: Record<CableType, CableTypeDef> = {
  cat5e: copper("Cat5e"),
  cat6: copper("Cat6"),
  cat6a: copper("Cat6a"),
  cat7: copper("Cat7"),
  cat8: copper("Cat8"),
  dac: direct("DAC"),
  aoc: direct("AOC"),
  "fiber-om3": fiber("Fiber OM3"),
  "fiber-om4": fiber("Fiber OM4"),
  "fiber-os2": fiber("Fiber OS2"),
  coax: {
    label: "Coax",
    category: "network",
    accepts: inFamily("coax"),
    fields: [],
    defaultKind: "bnc",
    color: "--vr-cable-copper",
  },
  wireless: {
    label: "Wi-Fi",
    category: "network",
    accepts: inFamily("wifi"),
    pair: (a, b) =>
      WIFI_HOST_TYPES.has(a.deviceTypeSlug) || WIFI_HOST_TYPES.has(b.deviceTypeSlug)
        ? null
        : "Wi-Fi needs an access point or router at one end.",
    fields: [FIELD.band, FIELD.wifiStandard],
    defaultKind: "wifi",
    dashed: true,
    color: "--vr-cable-wireless",
  },
  power: {
    label: "Power cord",
    category: "power",
    accepts: inFamily("outlet", "inlet"),
    pair: (a, b) =>
      (a.family === "outlet") !== (b.family === "outlet")
        ? null
        : "A power cord joins an outlet to an inlet.",
    fields: [FIELD.gauge],
    defaultKind: "c14",
    dashed: true,
    color: "--vr-cable-power",
  },
  dc: {
    label: "Power brick",
    category: "power",
    accepts: (end) =>
      end.family === "outlet" || end.family === "dc-inlet" || end.kind === "usb-c",
    pair: (a, b) =>
      (a.family === "outlet") !== (b.family === "outlet")
        ? null
        : "A power brick joins an outlet to a DC or USB-C inlet.",
    fields: [FIELD.wattage],
    defaultKind: "dc-barrel",
    dashed: true,
    color: "--vr-cable-power",
  },
  hdmi: same("HDMI", "display", "hdmi", "hdmi", [versionField("Version", VERSIONS.hdmi)]),
  displayport: same("DisplayPort", "display", "displayport", "displayport", [
    versionField("Version", VERSIONS.displayport),
  ]),
  dvi: same("DVI", "display", "dvi", "dvi", [FIELD.dviLink]),
  vga: same("VGA", "display", "vga", "vga"),
  usb: {
    label: "USB",
    category: "other",
    // A Thunderbolt port takes a USB cable; the reverse is not true.
    accepts: inFamily("usb", "thunderbolt"),
    fields: [versionField("Version", VERSIONS.usb)],
    defaultKind: "usb-a",
    color: "--vr-cable-other",
  },
  thunderbolt: same("Thunderbolt", "other", "thunderbolt", "thunderbolt", [
    versionField("Version", VERSIONS.thunderbolt),
  ]),
  serial: same("Serial", "other", "serial", "serial-rj45", [FIELD.wiring]),
  "usb-console": {
    label: "USB console",
    category: "other",
    accepts: inFamily("usb", "serial"),
    pair: (a, b) =>
      (a.family === "serial") !== (b.family === "serial")
        ? null
        : "A USB console cable joins USB to a serial port.",
    fields: [],
    defaultKind: "serial-rj45",
    color: "--vr-cable-other",
  },
  sas: same("Mini-SAS", "other", "sas", "sff-8644"),
  tunnel: {
    label: "Tunnel",
    category: "other",
    accepts: inFamily("tunnel"),
    // Home to the cloud, or cloud to cloud. Two boxes in the same room are
    // what a cable is for.
    pair: (a, b) =>
      isCloudType(a.deviceTypeSlug) || isCloudType(b.deviceTypeSlug)
        ? null
        : "A tunnel needs a cloud service at one end.",
    fields: [FIELD.protocol],
    defaultKind: "tunnel",
    dashed: true,
    color: "--vr-cable-tunnel",
  },
  other: same("Other", "other", "other", "other"),
};

export function isCableType(value: string): value is CableType {
  return value in CABLE_TYPE_DEFS;
}

/** Unknown slugs, from an old file or a hand-edited row, read as "other". */
export function cableType(slug: string): CableTypeDef {
  return isCableType(slug) ? CABLE_TYPE_DEFS[slug] : CABLE_TYPE_DEFS.other;
}

export function cableCategory(slug: string): CableCategory {
  return cableType(slug).category;
}

export function cableTypeLabel(slug: string): string {
  return isCableType(slug) ? CABLE_TYPE_DEFS[slug].label : slug;
}

export function typesIn(category: CableCategory): CableType[] {
  return CABLE_TYPES.filter((t) => CABLE_TYPE_DEFS[t].category === category);
}

/** The type a category starts on. */
export const DEFAULT_TYPE: Record<CableCategory, CableType> = {
  network: "cat6",
  power: "power",
  display: "hdmi",
  other: "usb",
};

/** The CSS custom property a type is drawn in, e.g. `--vr-cable-fiber`. */
export function cableColorToken(slug: string): string {
  return cableType(slug).color;
}

/** What to stroke a cable with: the colour recorded for it, else its type's. */
export function cableColor(slug: string, colorHex?: string | null): string {
  return colorHex || `var(${cableColorToken(slug)})`;
}

export function isDashed(slug: string): boolean {
  return cableType(slug).dashed === true;
}

/**
 * The stroke pattern a type is drawn with, or undefined for a solid line.
 *
 * Power dashes long, a tunnel dashes longer still, and a Wi-Fi link — no run
 * at all — dots. Shared so the floor, the topology and its export agree.
 */
export function dashArray(slug: string): string | undefined {
  if (!isDashed(slug)) return undefined;
  if (cableCategory(slug) === "power") return "4 3";
  if (slug === "tunnel") return "6 3";
  return "1.5 3";
}

export function detailsFor(slug: string, raw: CableDetails | null | undefined): CableDetails {
  if (!raw) return {};
  const out: Record<string, unknown> = {};
  for (const field of cableType(slug).fields) {
    const value = raw[field.key];
    if (value === undefined || value === null || value === "") continue;
    if (field.options && !field.options.some((o) => o.value === value)) continue;
    out[field.key] = value;
  }
  return out as CableDetails;
}

/** "S/FTP", "5 GHz · Wi-Fi 6", "65 W": the details, in a few characters. */
export function describeDetails(slug: string, raw: CableDetails | null | undefined): string {
  const details = detailsFor(slug, raw);
  const parts: string[] = [];
  for (const field of cableType(slug).fields) {
    const value = details[field.key];
    if (value === undefined) continue;
    const option = field.options?.find((o) => o.value === value);
    parts.push(option ? option.label : `${value}${field.unit ? ` ${field.unit}` : ""}`);
  }
  return parts.join(" · ");
}

/* -------------------------------------------------------------------------- */
/* Adapters                                                                   */
/* -------------------------------------------------------------------------- */

export const ADAPTERS = [
  "qsa",
  "dvi-hdmi",
  "hdmi-dvi",
  "dp-hdmi",
  "dp-dvi",
  "hdmi-vga",
  "dp-vga",
] as const;

export type Adapter = (typeof ADAPTERS)[number];

/** Something fitted to a port so it takes a cable it otherwise could not. */
export interface AdapterDef {
  label: string;
  /** Port kinds it plugs into. */
  fits: readonly PortKind[];
  /** What the cable then meets instead. */
  presents: PortFamily;
}

const DP_KINDS = ["displayport", "mini-dp"] as const;

export const ADAPTER_DEFS: Record<Adapter, AdapterDef> = {
  qsa: { label: "QSA", fits: ["qsfp+", "qsfp28", "qsfp-dd"], presents: "sfp-cage" },
  "dvi-hdmi": { label: "DVI→HDMI", fits: ["dvi"], presents: "hdmi" },
  "hdmi-dvi": { label: "HDMI→DVI", fits: ["hdmi"], presents: "dvi" },
  "dp-hdmi": { label: "DP→HDMI", fits: DP_KINDS, presents: "hdmi" },
  "dp-dvi": { label: "DP→DVI", fits: DP_KINDS, presents: "dvi" },
  "hdmi-vga": { label: "HDMI→VGA", fits: ["hdmi"], presents: "vga" },
  "dp-vga": { label: "DP→VGA", fits: DP_KINDS, presents: "vga" },
};

export function isAdapter(value: string): value is Adapter {
  return value in ADAPTER_DEFS;
}

/** An adapter slug from a row, or null if it is not one this build knows. */
export function asAdapter(value: string | null | undefined): Adapter | null {
  return value && isAdapter(value) ? value : null;
}

export function adapterLabel(slug: string | null | undefined): string {
  return slug && isAdapter(slug) ? ADAPTER_DEFS[slug].label : "";
}

/* -------------------------------------------------------------------------- */
/* The rules                                                                  */
/* -------------------------------------------------------------------------- */

export type Verdict = { ok: true } | { ok: false; reason: string };

const OK: Verdict = { ok: true };
const no = (reason: string): Verdict => ({ ok: false, reason });

function view(end: CableEnd): EndView | string {
  const def = portKindDef(end.kind);
  if (!end.adapter) {
    return { kind: end.kind, family: def.family, deviceTypeSlug: end.deviceTypeSlug };
  }
  if (!isAdapter(end.adapter)) return "Unknown adapter.";
  const adapter = ADAPTER_DEFS[end.adapter];
  if (!(adapter.fits as readonly string[]).includes(end.kind)) {
    return `A ${adapter.label} adapter doesn't fit ${def.label}.`;
  }
  return { kind: end.kind, family: adapter.presents, deviceTypeSlug: end.deviceTypeSlug };
}

/** The adapter that would let this port take this cable, if one exists. */
export function adapterThatFixes(slug: string, kind: string): Adapter | null {
  const type = cableType(slug);
  for (const adapter of ADAPTERS) {
    const def = ADAPTER_DEFS[adapter];
    if (!(def.fits as readonly string[]).includes(kind)) continue;
    if (type.accepts({ kind, family: def.presents, deviceTypeSlug: "" })) return adapter;
  }
  return null;
}

/** Whether one end, alone, can take this cable. */
export function checkEnd(slug: string, end: CableEnd): Verdict {
  if (!isCableType(slug)) return no("Unknown cable type.");
  if (!portKindFits(end.kind, end.deviceTypeSlug)) {
    return no("A cloud service only takes a tunnel.");
  }
  const type = CABLE_TYPE_DEFS[slug];
  const seen = view(end);
  if (typeof seen === "string") return no(seen);
  if (type.accepts(seen)) return OK;
  if (end.adapter) {
    return no(`${portKindLabel(end.kind)} with ${adapterLabel(end.adapter)} can't take ${type.label}.`);
  }

  const reason = `${portKindLabel(end.kind)} can't take ${type.label}.`;
  const fix = adapterThatFixes(slug, end.kind);
  return no(fix ? `${reason} Add a ${ADAPTER_DEFS[fix].label} adapter.` : reason);
}

/** Whether a cable of this type can join these two ends. */
export function checkConnection(slug: string, a: CableEnd, b: CableEnd): Verdict {
  const first = checkEnd(slug, a);
  if (!first.ok) return first;
  const second = checkEnd(slug, b);
  if (!second.ok) return second;

  const pair = CABLE_TYPE_DEFS[slug as CableType].pair;
  if (!pair) return OK;
  const reason = pair(view(a) as EndView, view(b) as EndView);
  return reason ? no(reason) : OK;
}

/** Cable types that could join these two ends, as they stand. */
export function typesBetween(a: CableEnd, b: CableEnd): CableType[] {
  return CABLE_TYPES.filter((t) => checkConnection(t, a, b).ok);
}

/* -------------------------------------------------------------------------- */
/* Labels                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * The label for the next cable in a run.
 *
 * "R1-09" becomes "R1-10", keeping the padding. A label with no number gets
 * " 2", so every cable in a sticky run is told apart. Empty stays empty.
 */
export function nextLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return label;
  const match = /^(.*?)(\d+)$/.exec(trimmed);
  if (!match) return `${trimmed} 2`;
  const [, head, digits] = match;
  return head + String(Number(digits) + 1).padStart(digits!.length, "0");
}
