import { isCloudFormFactor, rackFormFactor } from "./rackTypes";
import type { SpecKind } from "./schemas";

/**
 * The device type registry.
 *
 * One entry per kind of thing that can appear in a lab. This drives the
 * catalogue palette, which spec form is shown, how the faceplate is drawn, and
 * whether a device consumes rack units. Adding a type is a single entry here
 * plus a faceplate case in the renderer.
 */

/**
 * How a device is physically attached.
 *
 * All three real values describe an attachment someone could point at: bolted
 * to the rails, resting on a shelf, or bolted to another board. Where a device
 * *lives* is a different question, answered by its container — a rack, or one
 * of the locations in `rackTypes.ts`. Mount styles that were really places
 * (floor, wall, freestanding, cloud, on top of the rack) are locations now.
 *
 * `none` is what a device in a location carries. It is never offered in the
 * editor and exists only because the column is NOT NULL.
 */
export const MOUNT_STYLES = [
  "rackmount",
  "shelf",
  "attached",
  "none",
] as const;
export type MountStyle = (typeof MOUNT_STYLES)[number];

export const MOUNT_STYLE_LABELS: Record<MountStyle, string> = {
  rackmount: "Rack-mounted",
  shelf: "On a shelf",
  attached: "Attached to another device",
  none: "Not rack-mounted",
};

/**
 * What the editor offers. `none` follows from the container rather than being
 * chosen, and `attached` only becomes selectable once a host is picked.
 */
export const SELECTABLE_MOUNT_STYLES = [
  "rackmount",
  "shelf",
  "attached",
] as const satisfies readonly MountStyle[];

export function isMountStyle(value: string): value is MountStyle {
  return (MOUNT_STYLES as readonly string[]).includes(value);
}

/**
 * Forces the three placement columns into agreement.
 *
 * `mountStyle`, `parentDeviceId` and `uStart` only mean anything together, and
 * a value read back from an old export or an older version of this app can
 * disagree with the other two. Unlike `asWidthFraction` this cannot narrow a
 * value on its own — "floor" is only resolvable once you know whether the
 * device has a host or a unit — so every read boundary runs the whole triple
 * through here.
 *
 * `rackmount` with a null `uStart` is deliberate, not a failure: it is the
 * unplaced state, which the rack editor lists so the device stays reachable.
 */
export function normalizeMount(
  device: {
    mountStyle: string;
    uStart: number | null;
    parentDeviceId: string | null;
  },
  hostStyle?: MountStyle,
): { mountStyle: MountStyle; uStart: number | null } {
  if (device.parentDeviceId) {
    return { mountStyle: hostStyle ?? "shelf", uStart: null };
  }
  if (device.uStart != null) {
    return { mountStyle: "rackmount", uStart: device.uStart };
  }
  // Nothing carries it and it has no unit: either it is not in a rack at all,
  // or it is in one and waiting to be given a position.
  return {
    mountStyle: device.mountStyle === "none" ? "none" : "rackmount",
    uStart: null,
  };
}

/**
 * The mount style a container forces on whatever it holds, or null when the
 * container is a real rack and the device is free to say how it is fixed.
 *
 * A table, a wall and the cloud have no rails, so nothing in them is mounted
 * in any sense the rack model can describe.
 */
export function mountForContainer(
  rack: { formFactor: string } | null,
): MountStyle | null {
  if (!rack) return "none";
  return rackFormFactor(rack.formFactor).kind === "rack" ? null : "none";
}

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

/**
 * Read as a position, not a size — which is the whole difference between this
 * and a device's mounting width. "Left half" says where on the rails it sits
 * so something else can have the other half; how wide the rails themselves are
 * is `mountWidth`'s business.
 */
export const WIDTH_FRACTION_LABELS: Record<WidthFraction, string> = {
  full: "Full width",
  "half-left": "Left half",
  "half-right": "Right half",
  "third-left": "Left third",
  "third-center": "Centre third",
  "third-right": "Right third",
};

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
  | "cloud"
  /**
   * Not declared by any type: a box with aerials is a consumer router or an
   * access point, which are types a rack-mounted sibling shares. `Faceplate`
   * promotes `switch` and `box` to this when the device's own spec says it has
   * antennas, so a crab-style router is drawn as one and a 1U router is not.
   */
  | "wireless";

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
    hint: "The shelf makes room for what sits on it.",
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
  group:
    | "compute"
    | "network"
    | "storage"
    | "power"
    | "passive"
    | "peripheral"
    | "cloud"
    | "other";
  specKind: SpecKind;
  faceplate: FaceplateStyle;
  /**
   * How tall this is, in rack units.
   *
   * For something that bolts to the rails this is the size of the chassis. For
   * everything else it is the clearance it needs above whatever it stands on,
   * which is what makes a loaded shelf claim more than its own plate. Never 0:
   * a device with no height reserves nothing and can be mounted straight
   * through.
   */
  defaultUHeight: number;
  /** Whether this can be bolted to rails and claim the units it covers. */
  consumesU: boolean;
  /** False for passive hardware with nothing to plug a cable into. */
  hasPorts: boolean;
  /** False for anything that cannot run software — panels, shelves, power. */
  hasSoftware: boolean;
  /**
   * False for anything with nothing to plug into the mains — panels, shelves —
   * and for a cloud service, whose power is somebody else's bill.
   */
  drawsPower: boolean;
  /**
   * False for hardware with no network identity: no hostname, address, MAC,
   * firmware or management page. A serial number and asset tag still apply.
   */
  addressable: boolean;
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 4,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: false,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 2,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
    hosting: null,
    hue: 200,
    description: "Rack-mount network storage appliance — Synology RackStation, QNAP, UniFi UNVR.",
  }),
  "tower-nas": def({
    slug: "tower-nas",
    label: "Tower NAS",
    group: "storage",
    specKind: "compute",
    faceplate: "disk-shelf",
    // A desktop 2–4 bay unit stands about 165mm tall, so that is the clearance
    // it needs above a shelf.
    defaultUHeight: 4,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
    hosting: null,
    hue: 202,
    description: "Desktop NAS on a shelf or beside the rack — Synology DS, QNAP TS, TrueNAS Mini.",
  }),
  switch: def({
    slug: "switch",
    label: "Switch",
    group: "network",
    specKind: "network",
    faceplate: "switch",
    defaultUHeight: 1,
    consumesU: true,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: false,
    addressable: false,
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
    consumesU: true,
    hasPorts: false,
    hasSoftware: false,
    drawsPower: false,
    addressable: false,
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
    consumesU: true,
    hasPorts: false,
    hasSoftware: false,
    drawsPower: false,
    addressable: false,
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
    consumesU: true,
    hasPorts: false,
    hasSoftware: false,
    drawsPower: false,
    addressable: false,
    hosting: "shelf",
    hue: 70,
    description:
      "Rack shelf. Holds devices, sharing its unit with them unless set otherwise.",
  }),
  pdu: def({
    slug: "pdu",
    label: "PDU / power strip",
    group: "power",
    specKind: "pdu",
    faceplate: "pdu",
    defaultUHeight: 1,
    consumesU: true,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: true,
    addressable: true,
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: true,
    addressable: true,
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: true,
    addressable: true,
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
    defaultUHeight: 3,
    consumesU: false,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: true,
    addressable: true,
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
    consumesU: true,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
    hosting: null,
    hue: 300,
    description: "Rack console, KVM switch, or networked KVM such as a PiKVM.",
  }),
  /*
   * Cloud services. None of them is in the room, so none draws power or claims
   * a unit, and the only port any of them takes is a tunnel endpoint — which is
   * why they have ports at all.
   */
  "cloud-instance": def({
    slug: "cloud-instance",
    label: "Virtual machine",
    group: "cloud",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: false,
    addressable: true,
    hosting: null,
    hue: 215,
    description: "A cloud VM or VPS — EC2, Azure VM, Compute Engine, a Droplet.",
  }),
  "cloud-container": def({
    slug: "cloud-container",
    label: "Containers",
    group: "cloud",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: false,
    addressable: true,
    hosting: null,
    hue: 230,
    description: "A managed cluster or container service — EKS, AKS, GKE, ECS, Cloud Run.",
  }),
  "cloud-function": def({
    slug: "cloud-function",
    label: "Serverless function",
    group: "cloud",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: false,
    addressable: true,
    hosting: null,
    hue: 275,
    description: "Code run on demand — Lambda, Azure Functions, Cloud Functions, Workers.",
  }),
  "cloud-storage": def({
    slug: "cloud-storage",
    label: "Cloud storage",
    group: "cloud",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: false,
    addressable: true,
    hosting: null,
    hue: 195,
    description: "Object, block or file storage — S3, Blob Storage, Cloud Storage, B2.",
  }),
  "cloud-database": def({
    slug: "cloud-database",
    label: "Managed database",
    group: "cloud",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: false,
    addressable: true,
    hosting: null,
    hue: 180,
    description: "A hosted database or cache — RDS, Cosmos DB, Cloud SQL, DynamoDB.",
  }),
  "cloud-network": def({
    slug: "cloud-network",
    label: "Cloud networking",
    group: "cloud",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: false,
    drawsPower: false,
    addressable: true,
    hosting: null,
    hue: 200,
    description: "VPC, VPN gateway, load balancer, CDN or DNS.",
  }),
  "cloud-service": def({
    slug: "cloud-service",
    label: "Other cloud service",
    group: "cloud",
    specKind: "cloud",
    faceplate: "cloud",
    defaultUHeight: 1,
    consumesU: false,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: false,
    addressable: true,
    hosting: null,
    hue: 220,
    description: "A SaaS, monitoring, identity or messaging service that is part of the stack.",
  }),
  generic: def({
    slug: "generic",
    label: "Generic device",
    group: "other",
    specKind: "generic",
    faceplate: "blank",
    defaultUHeight: 1,
    consumesU: true,
    hasPorts: true,
    hasSoftware: true,
    drawsPower: true,
    addressable: true,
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

/** Whether this is something off-site rather than hardware in the room. */
export function isCloudType(slug: string): boolean {
  return deviceType(slug).group === "cloud";
}

/**
 * Whether a device of this type belongs in a container of this form factor.
 *
 * Cloud services go in a cloud location and nowhere else; hardware goes
 * anywhere but. Null is the "not in anything" bucket, which is for hardware.
 */
export function belongsIn(typeSlug: string, formFactor: string | null): boolean {
  const cloudContainer = formFactor != null && isCloudFormFactor(formFactor);
  return isCloudType(typeSlug) === cloudContainer;
}

export const DEVICE_GROUP_LABELS: Record<DeviceTypeDef["group"], string> = {
  compute: "Compute",
  network: "Networking",
  storage: "Storage",
  power: "Power",
  passive: "Passive",
  peripheral: "Peripherals",
  cloud: "Cloud",
  other: "Other",
};

export const DEVICE_GROUP_ORDER: DeviceTypeDef["group"][] = [
  "compute",
  "network",
  "storage",
  "power",
  "passive",
  "peripheral",
  "cloud",
  "other",
];
