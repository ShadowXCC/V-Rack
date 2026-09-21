import { z } from "zod";
import { deviceSpecsSchema } from "@/lib/specs/schemas";
import { PORT_KINDS, POE_MODES } from "@/lib/specs/common";
import { DEVICE_TYPE_SLUGS } from "@/lib/specs/deviceTypes";
import { WIDTH_FRACTIONS } from "@/lib/specs/deviceTypes";
import { MOUNT_WIDTHS, defaultMountWidth } from "@/lib/specs/mountWidth";

/**
 * The bundled hardware catalogue.
 *
 * Picking "Dell PowerEdge R730xd" should fill in 2U, the right power draw and a
 * rear panel with four gigabit ports and an iDRAC — the things everyone with
 * that machine would otherwise retype. Entries are plain JSON so adding one is
 * a readable pull request rather than a code change, and this schema is what
 * CI checks them against.
 *
 * Catalogue values are copied into a device when it is created. Editing an
 * entry here never reaches back into anyone's existing lab.
 */

/** A run of identical ports, expanded into real port rows on creation. */
export const portTemplateSchema = z.object({
  /** "GbE" becomes GbE 1, GbE 2, … ; a count of 1 uses the prefix alone. */
  labelPrefix: z.string().min(1).max(40),
  kind: z.enum(PORT_KINDS),
  count: z.number().int().min(1).max(128),
  speedMbps: z.number().int().positive().optional(),
  poe: z.enum(POE_MODES).optional(),
  face: z.enum(["front", "rear"]).default("rear"),
  groupLabel: z.string().max(40).optional(),
  uplink: z.boolean().optional(),
  startIndex: z.number().int().min(0).optional(),
});

export type PortTemplate = z.infer<typeof portTemplateSchema>;

export const catalogModelSchema = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lower-case letters, digits and hyphens."),
    vendor: z.string().min(1).max(60),
    model: z.string().min(1).max(120),
    /** Alternative names people search by, e.g. "R730xd", "USW-Pro-24-PoE". */
    aliases: z.array(z.string().max(60)).max(12).default([]),
    typeSlug: z.enum(DEVICE_TYPE_SLUGS as [string, ...string[]]),
    uHeight: z.number().int().min(0).max(60),
    widthFraction: z.enum(WIDTH_FRACTIONS).default("full"),
    /**
     * Which width of rails it needs. Omit it and the U height and width
     * fraction decide — see `defaultMountWidth`. Worth setting by hand when a
     * full-width 1U entry is really a desktop box with optional ears.
     */
    mountWidth: z.enum(MOUNT_WIDTHS).optional(),
    depthMm: z.number().positive().max(1500).optional(),
    /** Which face the device's own artwork represents. */
    faces: z.enum(["front", "rear", "both"]).default("both"),
    powerIdleW: z.number().nonnegative().max(20000).optional(),
    powerMaxW: z.number().nonnegative().max(20000).optional(),
    releaseYear: z.number().int().min(1980).max(2100).optional(),
    /** Where the figures came from, so a reviewer can check a contribution. */
    sourceUrl: z.string().url().optional(),
    notes: z.string().max(400).optional(),
    ports: z.array(portTemplateSchema).max(32).default([]),
    defaultSpecs: deviceSpecsSchema.optional(),
  })
  // Resolved here rather than at the call sites so every consumer — the
  // palette, the add action, the demo seed — gets a concrete width and none of
  // them can forget to apply the default.
  .transform((model) => ({
    ...model,
    mountWidth: model.mountWidth ?? defaultMountWidth(model.uHeight, model.widthFraction),
  }));

export type CatalogModel = z.infer<typeof catalogModelSchema>;

export const catalogFileSchema = z.object({
  $schema: z.string().optional(),
  models: z.array(catalogModelSchema),
});

/**
 * The file a model belongs in, derived from its vendor.
 *
 * The path is the taxonomy: a model lives in `<category>/<vendor>.json`, where
 * the category is `deviceType(typeSlug).group` and the file name is this. Both
 * are checked by `npm run catalog:validate`, so a file can only ever hold one
 * vendor and a contributor never has to guess where something goes.
 */
export function vendorFileSlug(vendor: string): string {
  return vendor
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/* -------------------------------------------------------------------------- */
/* Software catalogue                                                         */
/* -------------------------------------------------------------------------- */

/** Top-level directories under `software/`, one per kind. */
export const SOFTWARE_KINDS = [
  "os",
  "hypervisor",
  "vm",
  "container",
  "service",
] as const;

export const softwareEntrySchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-.]*$/),
  name: z.string().min(1).max(80),
  vendor: z.string().max(60).default(""),
  kind: z.enum(SOFTWARE_KINDS),
  /** Suggested versions, newest first; free text is always allowed too. */
  versions: z.array(z.string().max(40)).max(40).default([]),
  role: z.string().max(80).default(""),
  url: z.string().url().optional(),
});

export type SoftwareEntry = z.infer<typeof softwareEntrySchema>;

export const softwareFileSchema = z.object({
  $schema: z.string().optional(),
  entries: z.array(softwareEntrySchema),
});

/**
 * Broad operating-system families, one directory each under `software/os/`.
 *
 * "appliance" is for purpose-built distributions — TrueNAS, OPNsense — which
 * are filed under the job they do rather than the kernel they are built on,
 * because that is how people look for them.
 */
export const SOFTWARE_FAMILIES = [
  "windows",
  "linux",
  "bsd",
  "macos",
  "appliance",
] as const;

export type SoftwareFamily = (typeof SOFTWARE_FAMILIES)[number];

/**
 * A software entry with the taxonomy its path carries.
 *
 * Unlike a device's category, which is already implied by `typeSlug`, nothing
 * in the JSON says whether Debian is Linux or whether Jellyfin is a media
 * service. The directory does, so the loader attaches it rather than asking
 * contributors to repeat it in a field that could then disagree with the path.
 */
export interface CatalogSoftware extends SoftwareEntry {
  /** OS family from the directory; null for anything that is not an OS. */
  family: SoftwareFamily | null;
  /** The leaf file name: "server", "desktop", "media", "monitoring", … */
  group: string;
}

/* -------------------------------------------------------------------------- */
/* Expansion                                                                  */
/* -------------------------------------------------------------------------- */

export interface ExpandedPort {
  label: string;
  kind: string;
  speedMbps: number | null;
  poe: "none" | "passive" | "af" | "at" | "bt";
  face: "front" | "rear";
  index: number;
  groupLabel: string;
  isUplink: boolean;
}

/**
 * Turns a model's port templates into the concrete port rows a device gets.
 * A 24-port switch becomes 24 rows so each one can be cabled individually.
 */
export function expandPorts(templates: PortTemplate[]): ExpandedPort[] {
  const out: ExpandedPort[] = [];
  let index = 0;

  for (const template of templates) {
    const base = template.startIndex ?? index;
    for (let i = 0; i < template.count; i++) {
      out.push({
        label:
          template.count === 1
            ? template.labelPrefix
            : `${template.labelPrefix} ${i + 1}`,
        kind: template.kind,
        speedMbps: template.speedMbps ?? null,
        poe: template.poe ?? "none",
        face: template.face,
        index: base + i,
        groupLabel: template.groupLabel ?? template.labelPrefix,
        isUplink: template.uplink ?? false,
      });
    }
    index = base + template.count;
  }

  return out;
}
