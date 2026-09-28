import { z } from "zod";
import { PORT_KINDS, portCategory, portKindDef } from "./cabling";

/**
 * Shared vocabulary for hardware specs.
 *
 * Everything here is deliberately optional at the leaf level: a homelabber
 * documenting a Raspberry Pi should not be forced to fill in PSU redundancy,
 * and someone who only remembers "32GB of something" should still be able to
 * record that. Validation exists to keep the shape sane, not to interrogate.
 */

export const nonEmpty = z.string().trim().min(1).max(200);
export const optionalText = z.string().trim().max(200).optional();
export const optionalLongText = z.string().trim().max(4000).optional();
export const positiveInt = z.number().int().positive();
export const nonNegative = z.number().nonnegative();

/* -------------------------------------------------------------------------- */
/* Enumerations                                                               */
/* -------------------------------------------------------------------------- */

export const STORAGE_PROTOCOLS = [
  "nvme",
  "sata",
  "sas",
  "usb",
  "scsi",
  "ide",
  "emmc",
  "sd",
  "other",
] as const;

export const STORAGE_MEDIA = [
  "hdd",
  "ssd",
  "optane",
  "flash",
  "tape",
  "other",
] as const;

export const STORAGE_FORM_FACTORS = [
  "3.5in",
  "2.5in",
  "m.2-2280",
  "m.2-2242",
  "u.2",
  "e1.s",
  "pcie-aic",
  "sd",
  "usb",
  "other",
] as const;

export const RAM_TYPES = [
  "ddr2",
  "ddr3",
  "ddr4",
  "ddr5",
  "lpddr4",
  "lpddr5",
  "other",
] as const;

export const PCIE_CARD_KINDS = [
  "gpu",
  "nic",
  "hba",
  "raid",
  "nvme-adapter",
  "accelerator",
  "capture",
  "sound",
  "usb",
  "other",
] as const;

export const PCIE_GENERATIONS = ["1", "2", "3", "4", "5", "6"] as const;

/** Per-lane throughput in GB/s, used to compute a card's real bandwidth. */
export const PCIE_LANE_GBPS: Record<(typeof PCIE_GENERATIONS)[number], number> =
  {
    "1": 0.25,
    "2": 0.5,
    "3": 0.985,
    "4": 1.969,
    "5": 3.938,
    "6": 7.563,
  };

/**
 * Connector and cable vocabularies live with the rules that relate them, in
 * ./cabling. Re-exported here because every spec schema already reads them
 * from this file.
 */
export { PORT_KINDS, CABLE_TYPES as CABLE_MEDIA } from "./cabling";

export const POE_MODES = ["none", "passive", "af", "at", "bt"] as const;

/** Watts a switch must budget per port for each PoE standard. */
export const POE_PORT_WATTS: Record<(typeof POE_MODES)[number], number> = {
  none: 0,
  passive: 12,
  af: 15.4,
  at: 30,
  bt: 60,
};

export const PORT_FACES = ["front", "rear"] as const;

/* -------------------------------------------------------------------------- */
/* Component schemas                                                          */
/* -------------------------------------------------------------------------- */

export const cpuSchema = z.object({
  name: optionalText,
  brand: optionalText,
  socket: optionalText,
  count: positiveInt.max(8).optional(),
  cores: positiveInt.max(512).optional(),
  threads: positiveInt.max(1024).optional(),
  baseClockGhz: z.number().positive().max(10).optional(),
  boostClockGhz: z.number().positive().max(10).optional(),
  tdpW: z.number().positive().max(1000).optional(),
});

export const ramModuleSchema = z.object({
  name: optionalText,
  partNumber: optionalText,
  type: z.enum(RAM_TYPES).optional(),
  moduleCount: positiveInt.max(64).optional(),
  gbPerModule: z.number().positive().max(2048).optional(),
  speedMts: positiveInt.max(20000).optional(),
  channels: positiveInt.max(16).optional(),
  ecc: z.boolean().optional(),
  registered: z.boolean().optional(),
});

export const storageSchema = z.object({
  label: optionalText,
  protocol: z.enum(STORAGE_PROTOCOLS).optional(),
  medium: z.enum(STORAGE_MEDIA).optional(),
  formFactor: z.enum(STORAGE_FORM_FACTORS).optional(),
  count: positiveInt.max(1000).optional(),
  capacityTb: z.number().positive().max(1000).optional(),
  model: optionalText,
  /** e.g. "RAIDZ2", "mirror", "RAID10", "JBOD" */
  arrangement: optionalText,
});

export const pcieCardSchema = z.object({
  /**
   * Stable key tying a NIC's port rows to it, so renaming or reordering cards
   * never hands one card's cabled ports to another. Never shown.
   */
  id: z.string().regex(/^[A-Za-z0-9]{1,24}$/).optional(),
  name: optionalText,
  kind: z.enum(PCIE_CARD_KINDS).optional(),
  generation: z.enum(PCIE_GENERATIONS).optional(),
  lanes: z.number().int().positive().max(32).optional(),
  /** Physical slot it sits in, when that differs from its electrical lanes. */
  slotLanes: z.number().int().positive().max(32).optional(),
  vramGb: z.number().positive().max(1024).optional(),
  /** A NIC's ports. Saving turns these into port rows on the device. */
  portKind: z.enum(PORT_KINDS).optional(),
  portCount: positiveInt.max(16).optional(),
  portSpeedMbps: positiveInt.max(1_600_000).optional(),
  notes: optionalText,
});

export const psuSchema = z.object({
  name: optionalText,
  brand: optionalText,
  wattage: positiveInt.max(5000).optional(),
  count: positiveInt.max(8).optional(),
  redundant: z.boolean().optional(),
  efficiency: optionalText,
  modular: z.enum(["full", "semi", "none"]).optional(),
});

export const coolerSchema = z.object({
  name: optionalText,
  brand: optionalText,
  kind: z.enum(["air", "aio", "custom-loop", "passive", "stock"]).optional(),
});

export const fanSchema = z.object({
  name: optionalText,
  sizeMm: positiveInt.max(400).optional(),
  count: positiveInt.max(64).optional(),
  location: optionalText,
});

/** A run of identical ports, which is how switch datasheets describe them. */
export const portGroupSchema = z.object({
  label: optionalText,
  kind: z.enum(PORT_KINDS),
  count: positiveInt.max(512),
  speedMbps: positiveInt.max(1_600_000).optional(),
  poe: z.enum(POE_MODES).optional(),
  face: z.enum(PORT_FACES).optional(),
  uplink: z.boolean().optional(),
});

export type Cpu = z.infer<typeof cpuSchema>;
export type RamModule = z.infer<typeof ramModuleSchema>;
export type Storage = z.infer<typeof storageSchema>;
export type PcieCard = z.infer<typeof pcieCardSchema>;
export type Psu = z.infer<typeof psuSchema>;
export type Cooler = z.infer<typeof coolerSchema>;
export type Fan = z.infer<typeof fanSchema>;
export type PortGroup = z.infer<typeof portGroupSchema>;

/* -------------------------------------------------------------------------- */
/* Derived helpers                                                            */
/* -------------------------------------------------------------------------- */

/**
 * PCIe bandwidth is never stored — it is always derived from generation and
 * lane count, so a card can't drift into claiming an impossible figure.
 */
export function pcieBandwidthGbps(card: PcieCard): number | null {
  if (!card.generation || !card.lanes) return null;
  return Number((PCIE_LANE_GBPS[card.generation] * card.lanes).toFixed(2));
}

export function totalRamGb(modules: RamModule[] | undefined): number {
  if (!modules) return 0;
  return modules.reduce(
    (sum, m) => sum + (m.moduleCount ?? 0) * (m.gbPerModule ?? 0),
    0,
  );
}

export function totalStorageTb(entries: Storage[] | undefined): number {
  if (!entries) return 0;
  return entries.reduce(
    (sum, s) => sum + (s.count ?? 0) * (s.capacityTb ?? 0),
    0,
  );
}

export function totalCores(cpu: Cpu | undefined): number {
  if (!cpu?.cores) return 0;
  return cpu.cores * (cpu.count ?? 1);
}

export function totalThreads(cpu: Cpu | undefined): number {
  if (!cpu?.threads) return 0;
  return cpu.threads * (cpu.count ?? 1);
}

/** Outlets, inlets and DC jacks: anything a power cable lands on. */
export function isPowerPortKind(kind: string): boolean {
  return portCategory(kind) === "power";
}

/** Network ports with a physical jack, as opposed to a radio or a punch block. */
const WIRED_NETWORK_FAMILIES = new Set(["twisted-pair", "sfp-cage", "qsfp-cage", "fiber", "coax"]);

/**
 * Distinguishes a network port from a console, display or peripheral port.
 *
 * Counting "free ports" only means something for ports you could plug a machine
 * into — lumping HDMI, USB and SAS connectors into the same tally as RJ45 makes
 * the capacity numbers meaningless. A Wi-Fi radio and the punch block on the
 * back of a patch panel are left out for the same reason.
 */
export function isNetworkPortKind(kind: string): boolean {
  return WIRED_NETWORK_FAMILIES.has(portKindDef(kind).family);
}

/** What a network card's ports can be: any wired network jack or cage. */
export const NIC_PORT_KINDS = PORT_KINDS.filter(isNetworkPortKind);

/** Human label for a link speed, e.g. 10000 -> "10G", 2500 -> "2.5G". */
export function formatSpeed(mbps: number | null | undefined): string {
  if (!mbps) return "—";
  if (mbps >= 1000) {
    const g = mbps / 1000;
    return `${Number.isInteger(g) ? g : g.toFixed(1)}G`;
  }
  return `${mbps}M`;
}
