import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  catalogFileSchema,
  softwareFileSchema,
  SOFTWARE_FAMILIES,
  type CatalogModel,
  type CatalogSoftware,
  type SoftwareFamily,
} from "./schema";

/**
 * The catalogue is read from `catalog/` on disk, the same way migrations are
 * loaded in `db/index.ts`.
 *
 * The directory *is* the taxonomy — `devices/<category>/<vendor>.json` and
 * `software/<kind>/<family>/<group>.json` — so contributing a model is one new
 * JSON file and no code change at all. Nothing here enumerates the files, which
 * is why there is no list to forget to update; `npm run catalog:validate` is
 * what proves a file's path agrees with its contents.
 *
 * This module is server-only. Client components import types from `./schema`,
 * which are erased at compile time.
 */
const CATALOG_ROOT = path.join(process.cwd(), "catalog");

/** Every .json under `dir`, depth-first and sorted, so load order is stable. */
function jsonFiles(dir: string): string[] {
  const out: string[] = [];

  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...jsonFiles(full));
    else if (entry.name.endsWith(".json")) out.push(full);
  }

  return out;
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

function loadModels(): CatalogModel[] {
  const models: CatalogModel[] = [];
  const seen = new Set<string>();

  for (const file of jsonFiles(path.join(CATALOG_ROOT, "devices"))) {
    const parsed = catalogFileSchema.safeParse(readJson(file));
    if (!parsed.success) {
      // A malformed catalogue file must not take the whole app down; CI runs
      // `catalog:validate`, which fails loudly on exactly this.
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          `[catalog] skipping invalid file ${path.relative(CATALOG_ROOT, file)}:`,
          parsed.error.issues[0],
        );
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

function loadSoftware(): CatalogSoftware[] {
  const entries: CatalogSoftware[] = [];
  const seen = new Set<string>();
  const softwareRoot = path.join(CATALOG_ROOT, "software");

  for (const file of jsonFiles(softwareRoot)) {
    const parsed = softwareFileSchema.safeParse(readJson(file));
    if (!parsed.success) {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          `[catalog] skipping invalid file ${path.relative(CATALOG_ROOT, file)}:`,
          parsed.error.issues[0],
        );
      }
      continue;
    }

    // "os/linux/server.json" -> family "linux", group "server".
    const segments = path
      .relative(softwareRoot, file)
      .split(path.sep)
      .map((s) => s.replace(/\.json$/, ""));
    const group = segments.at(-1) ?? "";
    const maybeFamily = (segments.length > 2 ? segments[1] : "") ?? "";
    const family = (SOFTWARE_FAMILIES as readonly string[]).includes(maybeFamily)
      ? (maybeFamily as SoftwareFamily)
      : null;

    for (const entry of parsed.data.entries) {
      if (seen.has(entry.slug)) continue;
      seen.add(entry.slug);
      entries.push({ ...entry, family, group });
    }
  }

  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

let cachedModels: CatalogModel[] | null = null;
let cachedSoftware: CatalogSoftware[] | null = null;

/** In development the files are re-read, so editing JSON needs no restart. */
const isDev = process.env.NODE_ENV === "development";

export function catalogModels(): CatalogModel[] {
  if (isDev) return loadModels();
  cachedModels ??= loadModels();
  return cachedModels;
}

export function catalogModel(slug: string): CatalogModel | null {
  return catalogModels().find((m) => m.slug === slug) ?? null;
}

export function softwareCatalog(): CatalogSoftware[] {
  if (isDev) return loadSoftware();
  cachedSoftware ??= loadSoftware();
  return cachedSoftware;
}

export * from "./schema";
