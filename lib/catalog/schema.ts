import { z } from "zod";
import { deviceSpecsSchema } from "@/lib/specs/schemas";
import { PORT_KINDS, POE_MODES } from "@/lib/specs/common";
import { DEVICE_TYPE_SLUGS } from "@/lib/specs/deviceTypes";
import { WIDTH_FRACTIONS } from "@/lib/specs/deviceTypes";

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

export const catalogModelSchema = z.object({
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
});

export type CatalogModel = z.infer<typeof catalogModelSchema>;

export const catalogFileSchema = z.object({
  $schema: z.string().optional(),
  models: z.array(catalogModelSchema),
});

/* -------------------------------------------------------------------------- */
/* Software catalogue                                                         */
/* -------------------------------------------------------------------------- */

export const softwareEntrySchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-.]*$/),
  name: z.string().min(1).max(80),
  vendor: z.string().max(60).default(""),
  kind: z.enum(["os", "hypervisor", "vm", "container", "service"]),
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
