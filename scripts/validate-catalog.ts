/**
 * Validates every bundled catalogue file.
 *
 * Run by CI on each pull request, so a contributed model with a bad U height or
 * an unknown port type is caught in review rather than at someone's runtime.
 *
 * It also checks that each file's *path* agrees with its contents. The
 * directory is the taxonomy the app and the contributor both rely on, so a
 * switch filed under `compute/`, or two vendors sharing one file, is an error
 * here rather than a quietly wrong catalogue.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  catalogFileSchema,
  softwareFileSchema,
  vendorFileSlug,
  SOFTWARE_FAMILIES,
  SOFTWARE_KINDS,
} from "../lib/catalog/schema";
import { DEVICE_GROUP_ORDER, deviceType } from "../lib/specs/deviceTypes";
import { portKindFits } from "../lib/specs/cabling";

const ROOT = path.join(process.cwd(), "catalog");
const DEVICES_DIR = path.join(ROOT, "devices");
const SOFTWARE_DIR = path.join(ROOT, "software");

let errors = 0;
let modelCount = 0;
let softwareCount = 0;
const slugs = new Map<string, string>();
const softwareSlugs = new Map<string, string>();

function fail(file: string, message: string): void {
  console.error(`  ✗ ${file}: ${message}`);
  errors += 1;
}

/** Every .json under `dir`, relative to it, sorted. */
function jsonFiles(dir: string, base = dir): string[] {
  const out: string[] = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...jsonFiles(full, base));
    else if (entry.name.endsWith(".json")) out.push(path.relative(base, full));
  }

  return out.sort();
}

function readJson(dir: string, rel: string): unknown | null {
  try {
    return JSON.parse(readFileSync(path.join(dir, rel), "utf8"));
  } catch (error) {
    fail(rel, `not valid JSON — ${(error as Error).message}`);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Devices: <category>/<vendor>.json                                          */
/* -------------------------------------------------------------------------- */

console.log("catalog/devices");

for (const rel of jsonFiles(DEVICES_DIR)) {
  const segments = rel.split(path.sep);

  if (segments.length !== 2) {
    fail(
      rel,
      "must sit in a category directory, as <category>/<vendor>.json — " +
        `categories are ${DEVICE_GROUP_ORDER.join(", ")}`,
    );
    continue;
  }

  const category = segments[0] ?? "";
  const fileName = segments[1] ?? "";
  const vendorSlug = fileName.replace(/\.json$/, "");

  if (!(DEVICE_GROUP_ORDER as string[]).includes(category)) {
    fail(rel, `unknown category "${category}" — expected one of ${DEVICE_GROUP_ORDER.join(", ")}`);
    continue;
  }

  const raw = readJson(DEVICES_DIR, rel);
  if (raw === null) continue;

  const parsed = catalogFileSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 10)) {
      fail(rel, `${issue.path.join(".") || "(root)"} — ${issue.message}`);
    }
    continue;
  }

  for (const model of parsed.data.models) {
    modelCount += 1;

    const existing = slugs.get(model.slug);
    if (existing) {
      fail(rel, `duplicate slug "${model.slug}" (also in ${existing})`);
    }
    slugs.set(model.slug, rel);

    // The path is the taxonomy. Both of these name the file to move to, so the
    // fix never requires reading this script.
    const expectedCategory = deviceType(model.typeSlug).group;
    if (expectedCategory !== category) {
      fail(
        rel,
        `"${model.slug}" is a ${model.typeSlug} (${expectedCategory}) but lives in ` +
          `${category}/ — move it to ${expectedCategory}/${vendorSlug}.json`,
      );
    }

    const expectedVendorSlug = vendorFileSlug(model.vendor);
    if (expectedVendorSlug !== vendorSlug) {
      fail(
        rel,
        `"${model.slug}" has vendor "${model.vendor}" but lives in ${fileName} — ` +
          `move it to ${category}/${expectedVendorSlug}.json ` +
          "(one vendor per file)",
      );
    }

    // A rack server with no height would silently render as 1U; better to make
    // the contributor state it. Deliberately not generalised to every
    // `consumesU` type: a switch can be bolted to rails, but plenty of real
    // switches are desktop boxes, and uHeight 0 is the honest answer for them.
    // What they need on a shelf comes from the type's default instead.
    const type = deviceType(model.typeSlug);
    if (model.uHeight === 0 && model.typeSlug === "server") {
      fail(rel, `"${model.slug}" is a server with uHeight 0`);
    }

    // The schema fills an omitted width from the U height, and a 0U model
    // always resolves to "any" — so anything else here was written by hand and
    // contradicts itself: something with no height has nothing to bolt ears to.
    if (model.uHeight === 0 && model.mountWidth !== "any") {
      fail(
        rel,
        `"${model.slug}" is 0U but claims ${model.mountWidth} rack ears — ` +
          `give it a uHeight, or drop mountWidth`,
      );
    }

    // Ports on something with nothing to plug into are unreachable in the
    // editor, which hides the tab for these types.
    if (model.ports.length > 0 && !type.hasPorts) {
      fail(
        rel,
        `"${model.slug}" is a ${type.label.toLowerCase()}, which has no ports`,
      );
    }

    // A cloud service has no jacks; the server would refuse these on save.
    for (const template of model.ports) {
      if (!portKindFits(template.kind, model.typeSlug)) {
        fail(
          rel,
          `"${model.slug}" is a cloud service, which only takes tunnel ports — ` +
            `not ${template.kind}`,
        );
      }
    }

    if (
      model.powerIdleW != null &&
      model.powerMaxW != null &&
      model.powerIdleW > model.powerMaxW
    ) {
      fail(rel, `"${model.slug}" idle draw exceeds its max draw`);
    }

    const specKindMismatch =
      model.defaultSpecs &&
      model.typeSlug === "switch" &&
      model.defaultSpecs.kind !== "network";
    if (specKindMismatch) {
      fail(rel, `"${model.slug}" is a switch but its defaultSpecs are not "network"`);
    }
  }

  console.log(`  ✓ ${rel} (${parsed.data.models.length} models)`);
}

/* -------------------------------------------------------------------------- */
/* Software: <kind>/<family>/<group>.json for OSes, <kind>/<group>.json else  */
/* -------------------------------------------------------------------------- */

console.log("\ncatalog/software");

for (const rel of jsonFiles(SOFTWARE_DIR)) {
  const segments = rel.split(path.sep);
  const kind = segments[0] ?? "";
  const family = segments[1] ?? "";

  if (!(SOFTWARE_KINDS as readonly string[]).includes(kind)) {
    fail(rel, `unknown kind directory "${kind}" — expected one of ${SOFTWARE_KINDS.join(", ")}`);
    continue;
  }

  // Operating systems are filed by family; everything else is one level deep.
  const expectedDepth = kind === "os" ? 3 : 2;
  if (segments.length !== expectedDepth) {
    fail(
      rel,
      kind === "os"
        ? `operating systems go in os/<family>/<group>.json — families are ${SOFTWARE_FAMILIES.join(", ")}`
        : `${kind} files go in ${kind}/<group>.json`,
    );
    continue;
  }

  if (kind === "os" && !(SOFTWARE_FAMILIES as readonly string[]).includes(family)) {
    fail(
      rel,
      `unknown OS family "${family}" — expected one of ${SOFTWARE_FAMILIES.join(", ")}`,
    );
    continue;
  }

  const raw = readJson(SOFTWARE_DIR, rel);
  if (raw === null) continue;

  const parsed = softwareFileSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 10)) {
      fail(rel, `${issue.path.join(".") || "(root)"} — ${issue.message}`);
    }
    continue;
  }

  for (const entry of parsed.data.entries) {
    softwareCount += 1;

    const existing = softwareSlugs.get(entry.slug);
    if (existing) {
      fail(rel, `duplicate slug "${entry.slug}" (also in ${existing})`);
    }
    softwareSlugs.set(entry.slug, rel);

    if (entry.kind !== kind) {
      fail(
        rel,
        `"${entry.slug}" has kind "${entry.kind}" but lives under ${kind}/ — ` +
          `move it to ${entry.kind}/`,
      );
    }
  }

  console.log(`  ✓ ${rel} (${parsed.data.entries.length} entries)`);
}

/* -------------------------------------------------------------------------- */
/* The demo lab names catalogue slugs directly                                */
/* -------------------------------------------------------------------------- */

const demoSource = readFileSync(
  path.join(process.cwd(), "lib", "demo", "demoLab.ts"),
  "utf8",
);
const demoSlugs = new Set(
  [...demoSource.matchAll(/catalogModelId:\s*"([^"]+)"/g)].map((m) => m[1] ?? ""),
);

// A renamed slug fails silently at runtime: the lookup yields null and the demo
// lab seeds a blank 1U device with no ports. Catch it here instead.
for (const slug of [...demoSlugs].sort()) {
  if (!slugs.has(slug)) {
    fail("lib/demo/demoLab.ts", `references unknown catalogue slug "${slug}"`);
  }
}
console.log(`\n  ✓ demo lab (${demoSlugs.size} catalogue slugs resolve)`);

console.log("");
if (errors > 0) {
  console.error(`Catalogue validation failed with ${errors} problem(s).`);
  process.exit(1);
}
console.log(
  `Catalogue OK — ${modelCount} device models, ${softwareCount} software entries.`,
);
