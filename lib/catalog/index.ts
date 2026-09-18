import dellFile from "@/catalog/devices/dell.json";
import hpeSupermicroFile from "@/catalog/devices/hpe-supermicro.json";
import networkingFile from "@/catalog/devices/networking.json";
import passivePeripheralFile from "@/catalog/devices/passive-peripheral.json";
import smallComputeFile from "@/catalog/devices/small-compute.json";
import storagePowerFile from "@/catalog/devices/storage-power.json";
import ubiquitiFile from "@/catalog/devices/ubiquiti.json";
import softwareFile from "@/catalog/software.json";
import {
  catalogFileSchema,
  softwareFileSchema,
  type CatalogModel,
  type SoftwareEntry,
} from "./schema";

/**
 * The catalogue is imported rather than read from disk so it survives the
 * standalone build and works identically in dev, in the container, and in
 * tests. Adding a vendor file means adding one import line here — which is the
 * only code change a catalogue contribution needs, and it is documented in
 * CONTRIBUTING.md.
 */
const DEVICE_FILES = [
  ubiquitiFile,
  dellFile,
  hpeSupermicroFile,
  smallComputeFile,
  networkingFile,
  storagePowerFile,
  passivePeripheralFile,
];

function loadModels(): CatalogModel[] {
  const models: CatalogModel[] = [];
  const seen = new Set<string>();

  for (const file of DEVICE_FILES) {
    const parsed = catalogFileSchema.safeParse(file);
    if (!parsed.success) {
      // A malformed catalogue file must not take the whole app down; CI runs
      // `catalog:validate`, which fails loudly on exactly this.
      if (process.env.NODE_ENV !== "production") {
        console.warn("[catalog] skipping invalid file:", parsed.error.issues[0]);
      }
      continue;
    }
    for (const model of parsed.data.models) {
      if (seen.has(model.slug)) continue;
      seen.add(model.slug);
      models.push(model);
    }
  }

  return models.sort(
    (a, b) =>
      a.vendor.localeCompare(b.vendor) || a.model.localeCompare(b.model),
  );
}

let cachedModels: CatalogModel[] | null = null;
let cachedSoftware: SoftwareEntry[] | null = null;

export function catalogModels(): CatalogModel[] {
  cachedModels ??= loadModels();
  return cachedModels;
}

export function catalogModel(slug: string): CatalogModel | null {
  return catalogModels().find((m) => m.slug === slug) ?? null;
}

export function softwareCatalog(): SoftwareEntry[] {
  if (!cachedSoftware) {
    const parsed = softwareFileSchema.safeParse(softwareFile);
    cachedSoftware = parsed.success ? parsed.data.entries : [];
  }
  return cachedSoftware;
}

/** Free-text search across vendor, model and aliases for the palette. */
export function searchCatalog(query: string, typeSlug?: string): CatalogModel[] {
  const q = query.trim().toLowerCase();
  let models = catalogModels();

  if (typeSlug) models = models.filter((m) => m.typeSlug === typeSlug);
  if (!q) return models;

  const terms = q.split(/\s+/);
  return models
    .map((model) => {
      const haystack = [
        model.vendor,
        model.model,
        ...model.aliases,
        model.typeSlug,
      ]
        .join(" ")
        .toLowerCase();
      const score = terms.reduce(
        (sum, term) => sum + (haystack.includes(term) ? 1 : 0),
        0,
      );
      return { model, score };
    })
    .filter((entry) => entry.score === terms.length)
    .map((entry) => entry.model);
}

export function catalogByType(): Map<string, CatalogModel[]> {
  const map = new Map<string, CatalogModel[]>();
  for (const model of catalogModels()) {
    const list = map.get(model.typeSlug) ?? [];
    list.push(model);
    map.set(model.typeSlug, list);
  }
  return map;
}

export * from "./schema";
