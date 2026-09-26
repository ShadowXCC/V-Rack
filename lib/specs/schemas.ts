import { z } from "zod";
import {
  coolerSchema,
  cpuSchema,
  fanSchema,
  optionalLongText,
  optionalText,
  pcieCardSchema,
  portGroupSchema,
  positiveInt,
  psuSchema,
  ramModuleSchema,
  storageSchema,
  PORT_KINDS,
} from "./common";

/**
 * Device specs are stored as JSON on the device row and validated by a
 * discriminated union on `kind`. Several device types share a kind — a tower
 * PC, a mini PC, a Pi and a rack server all describe the same kind of thing, so
 * they all use `compute` rather than four near-identical schemas.
 */

export const computeSpecSchema = z.object({
  kind: z.literal("compute"),
  cpu: cpuSchema.optional(),
  ram: z.array(ramModuleSchema).max(32).optional(),
  storage: z.array(storageSchema).max(64).optional(),
  pcie: z.array(pcieCardSchema).max(32).optional(),
  psu: psuSchema.optional(),
  cooler: coolerSchema.optional(),
  fans: z.array(fanSchema).max(16).optional(),
  motherboard: optionalText,
  chassis: optionalText,
  bmc: optionalText,
});

export const networkSpecSchema = z.object({
  kind: z.literal("network"),
  ports: z.array(portGroupSchema).max(32).optional(),
  /** Layer 2, layer 3, or a smart/managed distinction. */
  managed: z.enum(["unmanaged", "smart", "managed", "l3"]).optional(),
  switchingCapacityGbps: z.number().positive().max(100_000).optional(),
  forwardingRateMpps: z.number().positive().max(100_000).optional(),
  poeBudgetW: z.number().positive().max(10_000).optional(),
  wifiStandards: z.array(optionalText).max(8).optional(),
  /** External aerials — what tells a crab-style router from a plain box. */
  antennaCount: positiveInt.max(16).optional(),
  firmware: optionalText,
  stackable: z.boolean().optional(),
  fanless: z.boolean().optional(),
});

export const patchPanelSpecSchema = z.object({
  kind: z.literal("patch-panel"),
  style: z.enum(["fixed", "keystone", "fiber"]).default("fixed"),
  portCount: positiveInt.max(144).optional(),
  portKind: z.enum(PORT_KINDS).optional(),
  category: optionalText,
  shielded: z.boolean().optional(),
  /**
   * Keystone panels are documented per-position, because the whole point of
   * them is that every position can be something different.
   */
  keystones: z
    .array(
      z.object({
        position: positiveInt.max(144),
        label: optionalText,
        kind: z.enum(PORT_KINDS).optional(),
        destination: optionalText,
      }),
    )
    .max(144)
    .optional(),
});

export const pduSpecSchema = z.object({
  kind: z.literal("pdu"),
  style: z.enum(["basic", "metered", "switched", "ats", "power-strip"]).optional(),
  inputVoltage: positiveInt.max(480).optional(),
  /**
   * Outlets are grouped into circuits so the power view can warn when one
   * breaker is oversubscribed rather than only checking the whole unit.
   */
  circuits: z
    .array(
      z.object({
        label: optionalText,
        ampRating: z.number().positive().max(100),
        outletCount: positiveInt.max(64),
        outletKind: z.enum(PORT_KINDS).optional(),
      }),
    )
    .max(16)
    .optional(),
  surgeProtection: z.boolean().optional(),
});

export const upsSpecSchema = z.object({
  kind: z.literal("ups"),
  capacityVa: positiveInt.max(50_000).optional(),
  capacityW: positiveInt.max(50_000).optional(),
  topology: z.enum(["standby", "line-interactive", "online"]).optional(),
  batteryCount: positiveInt.max(64).optional(),
  batteryInstalledAt: optionalText,
  outletCount: positiveInt.max(64).optional(),
  networkCard: z.boolean().optional(),
});

export const diskShelfSpecSchema = z.object({
  kind: z.literal("disk-shelf"),
  bayCount: positiveInt.max(200).optional(),
  bayFormFactor: z.enum(["3.5in", "2.5in", "mixed"]).optional(),
  interface: optionalText,
  populated: z.array(storageSchema).max(32).optional(),
  expanderModules: positiveInt.max(8).optional(),
});

export const shelfSpecSchema = z.object({
  kind: z.literal("shelf"),
  style: z.enum(["cantilever", "sliding", "fixed", "vented", "keyboard"]).optional(),
  depthMm: positiveInt.max(1200).optional(),
  maxLoadKg: z.number().positive().max(500).optional(),
  /**
   * Whether what stands on it shares the shelf's own unit — the tray sits in
   * the bottom of the space rather than taking a unit to itself. Absent means
   * yes, which is how most real shelves behave.
   */
  sharesUnit: z.boolean().optional(),
});

export const monitorSpecSchema = z.object({
  kind: z.literal("monitor"),
  sizeInches: z.number().positive().max(120).optional(),
  resolution: optionalText,
  refreshHz: positiveInt.max(1000).optional(),
  panelType: optionalText,
  touchscreen: z.boolean().optional(),
  mount: z.enum(["rack", "on-top", "vesa", "desk", "wall"]).optional(),
});

export const kvmSpecSchema = z.object({
  kind: z.literal("kvm"),
  style: z.enum(["rack-console", "ip-kvm", "usb-switch", "kvm-switch"]).optional(),
  portCount: positiveInt.max(64).optional(),
  hasIntegratedDisplay: z.boolean().optional(),
  maxResolution: optionalText,
  networked: z.boolean().optional(),
});

export const cloudSpecSchema = z.object({
  kind: z.literal("cloud"),
  provider: optionalText,
  region: optionalText,
  plan: optionalText,
  vcpu: positiveInt.max(512).optional(),
  ramGb: z.number().positive().max(8192).optional(),
  storageGb: z.number().positive().max(1_000_000).optional(),
  monthlyCostCents: z.number().int().nonnegative().max(100_000_000).optional(),
  publicIp: z.boolean().optional(),
  purpose: optionalLongText,
});

/** Anything the catalog doesn't model: user-defined key/value rows. */
export const genericSpecSchema = z.object({
  kind: z.literal("generic"),
  fields: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        value: z.string().trim().max(400),
        /** Mono rendering for part numbers, addresses and the like. */
        mono: z.boolean().optional(),
      }),
    )
    .max(64)
    .optional(),
});

export const deviceSpecsSchema = z.discriminatedUnion("kind", [
  computeSpecSchema,
  networkSpecSchema,
  patchPanelSpecSchema,
  pduSpecSchema,
  upsSpecSchema,
  diskShelfSpecSchema,
  shelfSpecSchema,
  monitorSpecSchema,
  kvmSpecSchema,
  cloudSpecSchema,
  genericSpecSchema,
]);

export type DeviceSpecs = z.infer<typeof deviceSpecsSchema>;
export type SpecKind = DeviceSpecs["kind"];

export type ComputeSpec = z.infer<typeof computeSpecSchema>;
export type NetworkSpec = z.infer<typeof networkSpecSchema>;
export type PatchPanelSpec = z.infer<typeof patchPanelSpecSchema>;
export type PduSpec = z.infer<typeof pduSpecSchema>;
export type UpsSpec = z.infer<typeof upsSpecSchema>;
export type DiskShelfSpec = z.infer<typeof diskShelfSpecSchema>;
export type ShelfSpec = z.infer<typeof shelfSpecSchema>;
export type MonitorSpec = z.infer<typeof monitorSpecSchema>;
export type KvmSpec = z.infer<typeof kvmSpecSchema>;
export type CloudSpec = z.infer<typeof cloudSpecSchema>;
export type GenericSpec = z.infer<typeof genericSpecSchema>;

/** An empty, valid spec object for a given kind — used when creating devices. */
export function emptySpecs(kind: SpecKind): DeviceSpecs {
  switch (kind) {
    case "compute":
      return { kind: "compute" };
    case "network":
      return { kind: "network", ports: [] };
    case "patch-panel":
      return { kind: "patch-panel", style: "fixed" };
    case "pdu":
      return { kind: "pdu", circuits: [] };
    case "ups":
      return { kind: "ups" };
    case "disk-shelf":
      return { kind: "disk-shelf" };
    case "shelf":
      return { kind: "shelf" };
    case "monitor":
      return { kind: "monitor" };
    case "kvm":
      return { kind: "kvm" };
    case "cloud":
      return { kind: "cloud" };
    case "generic":
      return { kind: "generic", fields: [] };
  }
}
