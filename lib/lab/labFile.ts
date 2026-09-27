import { z } from "zod";
import { deviceSpecsSchema } from "@/lib/specs/schemas";
import { MOUNT_WIDTHS, asMountWidth } from "@/lib/specs/mountWidth";
import { RACK_FRAME_STYLES } from "@/lib/specs/rackTypes";
import { LOOSE_LAST } from "./floor";
import { publicPolicySchema } from "./policy";
import type { Lab } from "./types";
import { flattenDevices, flattenWorkloads } from "./types";

/**
 * The lab file format.
 *
 * One JSON shape serves four purposes: a backup you can download, an import you
 * can restore, a history era's stored payload, and the bundled demo lab. That
 * is deliberate — it means the demo lab is exercised by the same code path a
 * user's restore takes, so the risky path is the one that runs on every fresh
 * install.
 *
 * Bump LAB_FILE_VERSION when the shape changes and add a migration in
 * `migrateLabFile` rather than breaking older files.
 */

export const LAB_FILE_VERSION = 1;

const isoDate = z.string().datetime({ offset: true });
const nullableIso = isoDate.nullable().optional();

const zoneSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(""),
  sortOrder: z.number().int().default(0),
});

const rackSchema = z.object({
  id: z.string(),
  zoneId: z.string().nullable().optional(),
  name: z.string(),
  vendor: z.string().default(""),
  model: z.string().default(""),
  formFactor: z.string().default("19in"),
  /** For a "rack-top" location, the rack it rests on. */
  sitsOnRackId: z.string().nullable().default(null),
  uHeight: z.number().int().min(0).max(100).default(42),
  uNumbering: z.enum(["bottom-up", "top-down"]).default("bottom-up"),
  holeType: z.enum(["square", "round", "threaded"]).default("square"),
  mountingHardware: z
    .enum(["cagenut", "rackstud", "bolt", "none"])
    .default("cagenut"),
  widthMm: z.number().nullable().optional(),
  depthMm: z.number().nullable().optional(),
  frameStyle: z.enum(RACK_FRAME_STYLES).nullable().optional(),
  purposeMarkdown: z.string().default(""),
  purchasedAt: nullableIso,
  priceCents: z.number().int().nullable().optional(),
  imageId: z.string().nullable().optional(),
  sortOrder: z.number().int().default(0),
  isPublic: z.boolean().default(true),
});

const deviceSchema = z.object({
  id: z.string(),
  rackId: z.string().nullable().optional(),
  parentDeviceId: z.string().nullable().optional(),
  catalogModelId: z.string().nullable().optional(),
  typeSlug: z.string().default("generic"),
  name: z.string(),
  vendor: z.string().default(""),
  model: z.string().default(""),
  mountStyle: z.string().default("rackmount"),
  uStart: z.number().int().nullable().optional(),
  uHeight: z.number().int().min(0).max(100).default(1),
  face: z.enum(["front", "rear", "both"]).default("both"),
  widthFraction: z.string().default("full"),
  /**
   * Null in a file written before devices had a mounting width, which the
   * import path resolves from the type and the width fraction. Nullable with a
   * default rather than optional on purpose: `.default()` makes the key
   * required in the output type, so the compiler makes `serializeLab` write it.
   */
  mountWidth: z.enum(MOUNT_WIDTHS).nullable().default(null),
  surfaceX: z.number().nullable().optional(),
  surfaceY: z.number().nullable().optional(),
  sortOrder: z.number().int().default(0),
  powerIdleW: z.number().nullable().optional(),
  powerMaxW: z.number().nullable().optional(),
  hostname: z.string().default(""),
  primaryIp: z.string().default(""),
  macAddress: z.string().default(""),
  managementUrl: z.string().default(""),
  serialNumber: z.string().default(""),
  assetTag: z.string().default(""),
  firmwareVersion: z.string().default(""),
  purchasedAt: nullableIso,
  priceCents: z.number().int().nullable().optional(),
  warrantyUntil: nullableIso,
  status: z
    .enum(["active", "standby", "offline", "retired", "planned"])
    .default("active"),
  specs: deviceSpecsSchema,
  notesMarkdown: z.string().default(""),
  privateNotes: z.string().default(""),
  imageId: z.string().nullable().optional(),
  isPublic: z.boolean().default(true),
});

const portSchema = z.object({
  id: z.string(),
  deviceId: z.string(),
  label: z.string(),
  kind: z.string().default("rj45"),
  speedMbps: z.number().int().nullable().optional(),
  poe: z.enum(["none", "passive", "af", "at", "bt"]).default("none"),
  face: z.enum(["front", "rear"]).default("rear"),
  index: z.number().int().default(0),
  groupLabel: z.string().default(""),
  isUplink: z.boolean().default(false),
  notes: z.string().default(""),
});

const cableSchema = z.object({
  id: z.string(),
  aPortId: z.string(),
  bPortId: z.string(),
  medium: z.string().default("cat6"),
  aAdapter: z.string().nullable().optional(),
  bAdapter: z.string().nullable().optional(),
  // Checked loosely here, as everything else in a file is: a restore should
  // bring back what was saved, and the editor strips what a type does not use.
  details: z.record(z.string(), z.unknown()).optional(),
  lengthCm: z.number().int().nullable().optional(),
  colorHex: z.string().nullable().optional(),
  negotiatedSpeedMbps: z.number().int().nullable().optional(),
  label: z.string().default(""),
  notes: z.string().default(""),
  isPublic: z.boolean().default(true),
});

const workloadSchema = z.object({
  id: z.string(),
  deviceId: z.string(),
  parentWorkloadId: z.string().nullable().optional(),
  kind: z
    .enum(["os", "hypervisor", "vm", "container", "service"])
    .default("service"),
  name: z.string(),
  vendor: z.string().default(""),
  version: z.string().default(""),
  role: z.string().default(""),
  vcpu: z.number().int().nullable().optional(),
  ramMb: z.number().int().nullable().optional(),
  diskGb: z.number().nullable().optional(),
  url: z.string().default(""),
  notesMarkdown: z.string().default(""),
  sortOrder: z.number().int().default(0),
  isPublic: z.boolean().default(true),
});

const wanLinkSchema = z.object({
  id: z.string(),
  name: z.string(),
  provider: z.string().default(""),
  medium: z.string().default("fiber-os2"),
  downMbps: z.number().int().nullable().optional(),
  upMbps: z.number().int().nullable().optional(),
  staticIp: z.boolean().default(false),
  monthlyCostCents: z.number().int().nullable().optional(),
  handoffPortId: z.string().nullable().optional(),
  notes: z.string().default(""),
  isPublic: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

const pageSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  summary: z.string().default(""),
  bodyMarkdown: z.string().default(""),
  isPublic: z.boolean().default(true),
  showInNav: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

const mediaSchema = z.object({
  id: z.string(),
  originalName: z.string(),
  mimeType: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  bytes: z.number().int(),
  sha256: z.string(),
  altText: z.string().default(""),
  /**
   * The `large` rendition, base64.
   *
   * Without it the metadata describes a file the importing instance has never
   * seen, so every rack photo arrives broken. Only `large` travels — the
   * thumbnail is derived on the way in, which is cheaper than doubling the
   * export to carry it. Optional so an era restore, where the files are already
   * on this disk, can leave it out.
   */
  data: z.string().optional(),
});

export const labContentSchema = z.object({
  zones: z.array(zoneSchema).default([]),
  racks: z.array(rackSchema).default([]),
  devices: z.array(deviceSchema).default([]),
  ports: z.array(portSchema).default([]),
  cables: z.array(cableSchema).default([]),
  workloads: z.array(workloadSchema).default([]),
  wanLinks: z.array(wanLinkSchema).default([]),
  pages: z.array(pageSchema).default([]),
  media: z.array(mediaSchema).default([]),
});

export const labSettingsSchema = z.object({
  siteTitle: z.string().default("V-Rack"),
  ownerName: z.string().default(""),
  tagline: z.string().default(""),
  projectUrl: z.string().default(""),
  ownerUrl: z.string().default(""),
  defaultTheme: z.enum(["dark", "light"]).default("dark"),
  kioskEnabled: z.boolean().default(true),
  kioskDwellMs: z.number().int().default(6000),
  kioskIdleMs: z.number().int().default(60000),
  topologyExportEnabled: z.boolean().default(false),
  publicPolicy: publicPolicySchema,
  energyCostPerKwh: z.number().default(0.15),
  currency: z.string().default("USD"),
  looseSortOrder: z.number().int().default(LOOSE_LAST),
});

export const labFileSchema = z.object({
  version: z.number().int().min(1).max(LAB_FILE_VERSION),
  exportedAt: isoDate.optional(),
  generator: z.string().optional(),
  lab: labContentSchema,
  /** Omitted in history eras, which must not silently rewrite site settings. */
  settings: labSettingsSchema.optional(),
});

export type LabFile = z.infer<typeof labFileSchema>;
export type LabContent = z.infer<typeof labContentSchema>;

/* -------------------------------------------------------------------------- */
/* Serialisation                                                              */
/* -------------------------------------------------------------------------- */

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** Turns a loaded lab into a file, for download, an era payload, or a backup. */
export function serializeLab(
  lab: Lab,
  options: {
    includeSettings?: boolean;
    pages?: LabContent["pages"];
    /**
     * Uploaded images, with their bytes where they are meant to travel.
     *
     * Passed in for the same reason as `pages`: this function is synchronous and
     * takes a loaded `Lab`, so it can neither query the media table nor read the
     * uploads directory. An era payload leaves it out — the files are already
     * here — and an export fills it so the photos arrive with the lab.
     */
    media?: LabContent["media"];
  } = {},
): LabFile {
  const devices = flattenDevices(lab);

  return {
    version: LAB_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    generator: "V-Rack",
    lab: {
      zones: lab.zones.map((z) => ({
        id: z.id,
        name: z.name,
        description: z.description,
        sortOrder: z.sortOrder,
      })),
      racks: lab.racks.map((r) => ({
        id: r.id,
        zoneId: r.zoneId,
        name: r.name,
        vendor: r.vendor,
        model: r.model,
        formFactor: r.formFactor,
        sitsOnRackId: r.sitsOnRackId ?? null,
        uHeight: r.uHeight,
        uNumbering: r.uNumbering,
        holeType: r.holeType,
        mountingHardware: r.mountingHardware,
        widthMm: r.widthMm,
        depthMm: r.depthMm,
        frameStyle: r.frameStyle,
        purposeMarkdown: r.purposeMarkdown,
        purchasedAt: iso(r.purchasedAt),
        priceCents: r.priceCents,
        imageId: r.imageId,
        sortOrder: r.sortOrder,
        isPublic: r.isPublic,
      })),
      devices: devices.map((d) => ({
        id: d.id,
        rackId: d.rackId,
        parentDeviceId: d.parentDeviceId,
        catalogModelId: d.catalogModelId,
        typeSlug: d.typeSlug,
        name: d.name,
        vendor: d.vendor,
        model: d.model,
        mountStyle: d.mountStyle,
        uStart: d.uStart,
        uHeight: d.uHeight,
        face: d.face,
        widthFraction: d.widthFraction,
        mountWidth: asMountWidth(d.mountWidth),
        surfaceX: d.surfaceX,
        surfaceY: d.surfaceY,
        sortOrder: d.sortOrder,
        powerIdleW: d.powerIdleW,
        powerMaxW: d.powerMaxW,
        hostname: d.hostname,
        primaryIp: d.primaryIp,
        macAddress: d.macAddress,
        managementUrl: d.managementUrl,
        serialNumber: d.serialNumber,
        assetTag: d.assetTag,
        firmwareVersion: d.firmwareVersion,
        purchasedAt: iso(d.purchasedAt),
        priceCents: d.priceCents,
        warrantyUntil: iso(d.warrantyUntil),
        status: d.status,
        specs: d.specs,
        notesMarkdown: d.notesMarkdown,
        privateNotes: d.privateNotes,
        imageId: d.imageId,
        isPublic: d.isPublic,
      })),
      ports: devices.flatMap((d) =>
        d.ports.map((p) => ({
          id: p.id,
          deviceId: p.deviceId,
          label: p.label,
          kind: p.kind,
          speedMbps: p.speedMbps,
          poe: p.poe,
          face: p.face,
          index: p.index,
          groupLabel: p.groupLabel,
          isUplink: p.isUplink,
          notes: p.notes,
        })),
      ),
      cables: lab.cables.map((c) => ({
        id: c.id,
        aPortId: c.aPortId,
        bPortId: c.bPortId,
        medium: c.medium,
        aAdapter: c.aAdapter,
        bAdapter: c.bAdapter,
        details: c.details,
        lengthCm: c.lengthCm,
        colorHex: c.colorHex,
        negotiatedSpeedMbps: c.negotiatedSpeedMbps,
        label: c.label,
        notes: c.notes,
        isPublic: c.isPublic,
      })),
      workloads: devices.flatMap((d) =>
        flattenWorkloads(d.workloads).map((w) => ({
          id: w.id,
          deviceId: w.deviceId,
          parentWorkloadId: w.parentWorkloadId,
          kind: w.kind,
          name: w.name,
          vendor: w.vendor,
          version: w.version,
          role: w.role,
          vcpu: w.vcpu,
          ramMb: w.ramMb,
          diskGb: w.diskGb,
          url: w.url,
          notesMarkdown: w.notesMarkdown,
          sortOrder: w.sortOrder,
          isPublic: w.isPublic,
        })),
      ),
      wanLinks: lab.wanLinks.map((w) => ({
        id: w.id,
        name: w.name,
        provider: w.provider,
        medium: w.medium,
        downMbps: w.downMbps,
        upMbps: w.upMbps,
        staticIp: w.staticIp,
        monthlyCostCents: w.monthlyCostCents,
        handoffPortId: w.handoffPortId,
        notes: w.notes,
        isPublic: w.isPublic,
        sortOrder: w.sortOrder,
      })),
      pages: options.pages ?? [],
      media: options.media ?? [],
    },
    settings: options.includeSettings
      ? labSettingsSchema.parse(lab.settings)
      : undefined,
  };
}

/** Applies forward migrations to a file written by an older version. */
export function migrateLabFile(input: unknown): unknown {
  // Only version 1 exists so far; this is the seam that keeps old exports
  // loadable once that changes.
  return input;
}

export interface ParseResult {
  ok: boolean;
  file?: LabFile;
  error?: string;
  issues?: string[];
}

export function parseLabFile(input: unknown): ParseResult {
  const parsed = labFileSchema.safeParse(migrateLabFile(input));
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 12)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    return {
      ok: false,
      error: "That file is not a valid V-Rack export.",
      issues,
    };
  }

  const file = parsed.data;
  const problems = checkReferentialIntegrity(file.lab);
  if (problems.length > 0) {
    return {
      ok: false,
      error: "The file is well-formed but its internal references do not line up.",
      issues: problems.slice(0, 12),
    };
  }

  return { ok: true, file };
}

/**
 * An import is untrusted input that will be written straight into the database,
 * so dangling references are caught here rather than by a foreign key error
 * halfway through the restore.
 */
/**
 * Devices ordered so that a host always precedes anything it carries.
 *
 * Chains run deeper than one level — a HAT on a Pi on a shelf — so this is a
 * real topological walk rather than a split into "parented" and "not".
 * Cycles are rejected before an import gets here; should one reach this anyway
 * it terminates rather than looping, and no device is ever dropped.
 */
export function orderByHost<T extends { id: string; parentDeviceId?: string | null }>(
  all: T[],
): T[] {
  const byId = new Map(all.map((device) => [device.id, device]));
  const ordered: T[] = [];
  const seen = new Set<string>();

  const place = (device: T) => {
    if (seen.has(device.id)) return;
    // Marked before the walk up, so a loop stops here instead of recurring.
    seen.add(device.id);
    const host = device.parentDeviceId ? byId.get(device.parentDeviceId) : undefined;
    if (host) place(host);
    ordered.push(device);
  };

  for (const device of all) place(device);
  return ordered;
}

/**
 * Devices whose chain of hosts loops back on itself.
 *
 * Walks up from each device with a step budget rather than recursing, so a
 * hostile file cannot blow the stack.
 */
function devicesInCycle<T extends { id: string; name: string; parentDeviceId?: string | null }>(
  all: T[],
): T[] {
  const byId = new Map(all.map((device) => [device.id, device]));

  return all.filter((device) => {
    const seen = new Set<string>([device.id]);
    let current = device.parentDeviceId ?? null;

    while (current) {
      if (seen.has(current)) return true;
      seen.add(current);
      current = byId.get(current)?.parentDeviceId ?? null;
    }
    return false;
  });
}

/**
 * Workloads whose chain of parents loops back on itself.
 *
 * The same walk as `devicesInCycle`, for the same reason: the stack nests
 * through `parentWorkloadId`, which is not a foreign key, so nothing in the
 * database stops a ring of them.
 */
function workloadsInCycle<
  T extends { id: string; name: string; parentWorkloadId?: string | null },
>(all: T[]): T[] {
  const byId = new Map(all.map((workload) => [workload.id, workload]));

  return all.filter((workload) => {
    const seen = new Set<string>([workload.id]);
    let current = workload.parentWorkloadId ?? null;

    while (current) {
      if (seen.has(current)) return true;
      seen.add(current);
      current = byId.get(current)?.parentWorkloadId ?? null;
    }
    return false;
  });
}

function checkReferentialIntegrity(content: LabContent): string[] {
  const problems: string[] = [];
  const rackIds = new Set(content.racks.map((r) => r.id));
  const deviceIds = new Set(content.devices.map((d) => d.id));
  const portIds = new Set(content.ports.map((p) => p.id));
  const zoneIds = new Set(content.zones.map((z) => z.id));
  const workloadIds = new Set(content.workloads.map((w) => w.id));

  for (const rack of content.racks) {
    if (rack.zoneId && !zoneIds.has(rack.zoneId)) {
      problems.push(`Rack "${rack.name}" points at a zone that is not in the file.`);
    }
  }
  for (const device of content.devices) {
    if (device.rackId && !rackIds.has(device.rackId)) {
      problems.push(`Device "${device.name}" points at a missing rack.`);
    }
    if (device.parentDeviceId && !deviceIds.has(device.parentDeviceId)) {
      problems.push(`Device "${device.name}" points at a missing parent device.`);
    }
  }
  // A ring of hosts — A carries B carries A — passes every check above, but
  // no device in it is reachable from any root, so the whole ring would
  // silently vanish from the restored lab. Name it instead.
  for (const device of devicesInCycle(content.devices)) {
    problems.push(`Device "${device.name}" is mounted on itself, directly or through another device.`);
  }
  for (const port of content.ports) {
    if (!deviceIds.has(port.deviceId)) {
      problems.push(`Port "${port.label}" points at a missing device.`);
    }
  }
  for (const cable of content.cables) {
    if (!portIds.has(cable.aPortId) || !portIds.has(cable.bPortId)) {
      problems.push(`A cable points at a port that is not in the file.`);
    }
  }
  for (const workload of content.workloads) {
    if (!deviceIds.has(workload.deviceId)) {
      problems.push(`Workload "${workload.name}" points at a missing device.`);
    }
    if (
      workload.parentWorkloadId &&
      !workloadIds.has(workload.parentWorkloadId)
    ) {
      problems.push(`Workload "${workload.name}" points at a missing parent.`);
    }
  }
  // Same trap as a ring of hosts: every parent resolves, so the check above is
  // happy, but nothing in the ring is reachable from a root and the whole
  // stack would vanish from the restored lab.
  for (const workload of workloadsInCycle(content.workloads)) {
    problems.push(
      `Workload "${workload.name}" runs inside itself, directly or through another.`,
    );
  }
  for (const link of content.wanLinks) {
    if (link.handoffPortId && !portIds.has(link.handoffPortId)) {
      problems.push(`WAN link "${link.name}" points at a missing handoff port.`);
    }
  }

  return problems;
}
