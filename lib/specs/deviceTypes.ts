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
] as const;
export type MountStyle = (typeof MOUNT_STYLES)[number];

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
  /** Shelves host other devices without those devices claiming rack units. */
  canHostChildren: boolean;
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
    canHostChildren: false,
    hue: 250,
    description: "Rack-mounted server — Dell, HP, Supermicro, Xserve or a custom chassis.",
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
    hue: 150,
    description: "Raspberry Pi and clone boards.",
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: true,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
    canHostChildren: false,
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
