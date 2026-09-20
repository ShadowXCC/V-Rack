import type { SpecKind } from "./schemas";

/**
 * The device type registry.
 *
 * One entry per kind of thing that can appear in a lab. This drives the
 * catalogue palette, which spec form is shown, how the faceplate is drawn, and
 * whether a device consumes rack units. Adding a type is a single entry here
 * plus a faceplate case in the renderer.
 */

export const MOUNT_STYLES = [
  "rackmount",
  "shelf",
  "ontop",
  "floor",
  "wall",
  "freestanding",
  "cloud",
  "attached",
] as const;
export type MountStyle = (typeof MOUNT_STYLES)[number];

export const MOUNT_STYLE_LABELS: Record<MountStyle, string> = {
  rackmount: "Rack-mounted",
  shelf: "On a shelf",
  ontop: "On top of rack",
  floor: "On the floor",
  wall: "Wall-mounted",
  freestanding: "Freestanding",
  cloud: "In the cloud",
  attached: "Attached to another device",
};

export const DEVICE_FACES = ["front", "rear", "both"] as const;
export type DeviceFace = (typeof DEVICE_FACES)[number];

export const WIDTH_FRACTIONS = [
  "full",
  "half-left",
  "half-right",
  "third-left",
  "third-center",
  "third-right",
] as const;
export type WidthFraction = (typeof WIDTH_FRACTIONS)[number];

/** Narrows a width fraction read back from the database. */
export function asWidthFraction(value: string): WidthFraction {
  return (WIDTH_FRACTIONS as readonly string[]).includes(value)
    ? (value as WidthFraction)
    : "full";
}

/** How the placeholder faceplate is drawn until real artwork exists. */
export type FaceplateStyle =
  | "server"
  | "switch"
  | "patch"
  | "brush"
  | "blank"
  | "pdu"
  | "ups"
  | "disk-shelf"
  | "shelf"
  | "screen"
  | "tower"
  | "board"
  | "box"
  | "cloud";

/**
 * The two ways one device can carry another.
 *
 * A shelf holds things on its surface; a Pi has boards bolted to its header.
 * Both are the same `parentDeviceId` link and neither child claims a rack unit,
 * but they are worded and drawn differently, so the distinction is named once
 * here rather than re-derived from the host's type at every call site.
 */
export type HostingStyle = "shelf" | "attached";

export interface HostingDef {
  /** What a child of this host is mounted as. */
  childMountStyle: MountStyle;
  /** Inspector field label. */
  fieldLabel: string;
  /** The inspector's "no host" option. */
  emptyOption: string;
  hint: string;
  /** Detail-panel heading above the list of children. */
  childrenHeading: string;
  /** Reads as `${child} ${relation} ${host}`, for labels and aria text. */
  relation: string;
  /**
   * A shelf holds things on its surface, so its children are drawn as their own
   * chassis in the band above it. An attached board shares its host's
   * footprint, so it gets a badge on the host instead.
   */
  render: "band" | "badge";
}

export const HOSTING: Record<HostingStyle, HostingDef> = {
  shelf: {
    childMountStyle: "shelf",
    fieldLabel: "Sitting on a shelf",
    emptyOption: "Not on a shelf",
    hint: "Devices on a shelf are documented in the rack without claiming a unit of their own.",
    childrenHeading: "On this shelf",
    relation: "on",
    render: "band",
  },
  attached: {
    childMountStyle: "attached",
    fieldLabel: "Mounted on",
    emptyOption: "Not attached to anything",
    hint: "A HAT or module shares the footprint of the board it is bolted to, so it claims no rack unit of its own.",
    childrenHeading: "Attached to it",
    relation: "mounted on",
    render: "badge",
  },
};

export interface DeviceTypeDef {
  slug: string;
  label: string;
  /** Short grouping used by the catalogue palette. */
  group: "compute" | "network" | "storage" | "power" | "passive" | "peripheral" | "other";
  specKind: SpecKind;
  faceplate: FaceplateStyle;
  defaultUHeight: number;
  defaultMountStyle: MountStyle;
  /** False for things that sit on a surface or exist only in the cloud. */
  consumesU: boolean;
  /**
   * How this type carries other devices, or null if it carries none. Children
   * never claim rack units of their own, whichever style it is.
   */
  hosting: HostingStyle | null;
  /** Hue used for the type badge and topology node, in oklch degrees. */
  hue: number;
  description: string;
}

function def(d: DeviceTypeDef): DeviceTypeDef {
  return d;
}

export const DEVICE_TYPES = {
  server: def({
    slug: "server",
    label: "Rack server",
    group: "compute",
    specKind: "compute",
    faceplate: "server",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 250,
    description: "Rack-mounted server — Dell, HP, Supermicro, Xserve or a custom chassis.",
  }),
  "tower-server": def({
    slug: "tower-server",
    label: "Tower server",
    group: "compute",
    specKind: "compute",
    faceplate: "tower",
    // Most tower servers ship a rack-conversion kit, so they have a real U
    // height even though they usually stand on the floor and claim none.
    defaultUHeight: 5,
    defaultMountStyle: "floor",
    consumesU: false,
    hosting: null,
    hue: 258,
    description:
      "Tower server — a PowerEdge T-series or ProLiant ML, standing on the floor or converted to rack.",
  }),
  "tower-pc": def({
    slug: "tower-pc",
    label: "Tower PC",
    group: "compute",
    specKind: "compute",
    faceplate: "tower",
    defaultUHeight: 0,
    defaultMountStyle: "floor",
    consumesU: false,
    hosting: null,
    hue: 265,
    description: "A full tower, custom-built or from an OEM, standing beside or on the rack.",
  }),
  "mini-pc": def({
    slug: "mini-pc",
    label: "Mini PC",
    group: "compute",
    specKind: "compute",
    faceplate: "box",
    defaultUHeight: 0,
    defaultMountStyle: "shelf",
    consumesU: false,
    hosting: null,
    hue: 285,
    description: "Small form factor machine — Dell Micro, HP Mini, Lenovo Tiny, Mac Mini, NUC.",
  }),
  sbc: def({
    slug: "sbc",
    label: "Single board computer",
    group: "compute",
    specKind: "compute",
    faceplate: "board",
    defaultUHeight: 0,
    defaultMountStyle: "shelf",
    consumesU: false,
    hosting: "attached",
    hue: 150,
    description: "Raspberry Pi and clone boards. Takes HATs and other expansion boards.",
  }),
  "carrier-board": def({
    slug: "carrier-board",
    label: "Carrier board",
    group: "compute",
    specKind: "compute",
    faceplate: "board",
    defaultUHeight: 0,
    defaultMountStyle: "shelf",
    consumesU: false,
    hosting: "attached",
    hue: 135,
    description:
      "Board a compute module plugs into, and which carries the real ports — a CM4 IO board, a Turing Pi, a cluster board.",
  }),
  "compute-module": def({
    slug: "compute-module",
    label: "Compute module",
    group: "compute",
    specKind: "compute",
    faceplate: "board",
    defaultUHeight: 0,
    defaultMountStyle: "attached",
    consumesU: false,
    hosting: null,
    hue: 160,
    description:
      "A Raspberry Pi Compute Module or similar. It has the processor and memory but no ports of its own, so it needs a carrier board.",
  }),
  "expansion-board": def({
    slug: "expansion-board",
    label: "Expansion board / HAT",
    group: "compute",
    specKind: "compute",
    faceplate: "board",
    defaultUHeight: 0,
    defaultMountStyle: "attached",
    consumesU: false,
    // HATs stack, so a board can itself carry another.
    hosting: "attached",
    hue: 120,
    description:
      "A HAT or mezzanine bolted onto a board — PoE, NVMe, SATA, an accelerator.",
  }),
  nas: def({
    slug: "nas",
    label: "NAS",
    group: "storage",
    specKind: "compute",
    faceplate: "disk-shelf",
    defaultUHeight: 0,
    defaultMountStyle: "shelf",
    consumesU: false,
    hosting: null,
    hue: 200,
    description: "Turnkey network storage appliance — Synology, QNAP, TrueNAS Mini.",
  }),
  switch: def({
    slug: "switch",
    label: "Switch",
    group: "network",
    specKind: "network",
    faceplate: "switch",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 196,
    description: "Managed or unmanaged ethernet switch.",
  }),
  router: def({
    slug: "router",
    label: "Router",
    group: "network",
    specKind: "network",
    faceplate: "switch",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 210,
    description: "ISP-supplied, consumer, or rack-mount router / gateway.",
  }),
  firewall: def({
    slug: "firewall",
    label: "Firewall",
    group: "network",
    specKind: "network",
    faceplate: "switch",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 25,
    description: "Dedicated firewall appliance — pfSense, OPNsense, Fortigate, UniFi Gateway.",
  }),
  "access-point": def({
    slug: "access-point",
    label: "Access point",
    group: "network",
    specKind: "network",
    faceplate: "box",
    defaultUHeight: 0,
    defaultMountStyle: "wall",
    consumesU: false,
    hosting: null,
    hue: 170,
    description: "Wireless access point, usually mounted away from the rack.",
  }),
  "network-other": def({
    slug: "network-other",
    label: "Other network gear",
    group: "network",
    specKind: "network",
    faceplate: "switch",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 185,
    description: "Media converters, modems, controllers and anything else on the wire.",
  }),
  "patch-panel": def({
    slug: "patch-panel",
    label: "Patch panel",
    group: "passive",
    specKind: "patch-panel",
    faceplate: "patch",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 80,
    description: "Fixed or keystone patch panel terminating structured cabling.",
  }),
  "brush-panel": def({
    slug: "brush-panel",
    label: "Brush / pass-through",
    group: "passive",
    specKind: "generic",
    faceplate: "brush",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 60,
    description: "Cable pass-through or brush panel for routing cables between faces.",
  }),
  "blank-panel": def({
    slug: "blank-panel",
    label: "Blank panel",
    group: "passive",
    specKind: "generic",
    faceplate: "blank",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 250,
    description: "Filler panel for airflow management.",
  }),
  shelf: def({
    slug: "shelf",
    label: "Shelf",
    group: "passive",
    specKind: "shelf",
    faceplate: "shelf",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: "shelf",
    hue: 70,
    description:
      "Rack shelf. Devices placed on it are documented in the rack without claiming rack units of their own.",
  }),
  pdu: def({
    slug: "pdu",
    label: "PDU / power strip",
    group: "power",
    specKind: "pdu",
    faceplate: "pdu",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 30,
    description: "Power distribution unit or strip. Devices draw from its outlets.",
  }),
  ups: def({
    slug: "ups",
    label: "UPS",
    group: "power",
    specKind: "ups",
    faceplate: "ups",
    defaultUHeight: 2,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 45,
    description: "Battery backup feeding the rack.",
  }),
  "disk-shelf": def({
    slug: "disk-shelf",
    label: "Disk shelf",
    group: "storage",
    specKind: "disk-shelf",
    faceplate: "disk-shelf",
    defaultUHeight: 2,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 205,
    description: "JBOD / SAS expansion shelf full of drive bays.",
  }),
  monitor: def({
    slug: "monitor",
    label: "Monitor",
    group: "peripheral",
    specKind: "monitor",
    faceplate: "screen",
    defaultUHeight: 0,
    defaultMountStyle: "ontop",
    consumesU: false,
    hosting: null,
    hue: 240,
    description: "Display mounted in the rack, on top of it, or on the wall.",
  }),
  kvm: def({
    slug: "kvm",
    label: "KVM",
    group: "peripheral",
    specKind: "kvm",
    faceplate: "screen",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 300,
    description: "Rack console, KVM switch, or networked KVM such as a PiKVM.",
  }),
  "cloud-service": def({
    slug: "cloud-service",
    label: "Cloud service",
    group: "other",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 0,
    defaultMountStyle: "cloud",
    consumesU: false,
    hosting: null,
    hue: 220,
    description: "A VPS, managed service or SaaS that is part of the stack but not in the room.",
  }),
  generic: def({
    slug: "generic",
    label: "Generic device",
    group: "other",
    specKind: "generic",
    faceplate: "blank",
    defaultUHeight: 1,
    defaultMountStyle: "rackmount",
    consumesU: true,
    hosting: null,
    hue: 250,
    description: "Anything else — set the rack units and define your own fields.",
  }),
} as const satisfies Record<string, DeviceTypeDef>;

export type DeviceTypeSlug = keyof typeof DEVICE_TYPES;

export const DEVICE_TYPE_SLUGS = Object.keys(DEVICE_TYPES) as DeviceTypeSlug[];

export function isDeviceTypeSlug(value: string): value is DeviceTypeSlug {
  return Object.hasOwn(DEVICE_TYPES, value);
}

export function deviceType(slug: string): DeviceTypeDef {
  return isDeviceTypeSlug(slug) ? DEVICE_TYPES[slug] : DEVICE_TYPES.generic;
}

/** How a type carries other devices, or null if it carries none. */
export function hostingOf(slug: string): HostingDef | null {
  const style = deviceType(slug).hosting;
  return style ? HOSTING[style] : null;
}

export function canHostChildren(slug: string): boolean {
  return deviceType(slug).hosting !== null;
}

export const DEVICE_GROUP_LABELS: Record<DeviceTypeDef["group"], string> = {
  compute: "Compute",
  network: "Networking",
  storage: "Storage",
  power: "Power",
  passive: "Passive",
  peripheral: "Peripherals",
  other: "Other",
};

export const DEVICE_GROUP_ORDER: DeviceTypeDef["group"][] = [
  "compute",
  "network",
  "storage",
  "power",
  "passive",
  "peripheral",
  "other",
];
