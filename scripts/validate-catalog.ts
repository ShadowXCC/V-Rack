/**
 * Validates every bundled catalogue file.
 *
 * Run by CI on each pull request, so a contributed model with a bad U height or
 * an unknown port type is caught in review rather than at someone's runtime.
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { catalogFileSchema, softwareFileSchema } from "../lib/catalog/schema";

const ROOT = path.join(process.cwd(), "catalog");
const DEVICES_DIR = path.join(ROOT, "devices");

let errors = 0;
let modelCount = 0;
const slugs = new Map<string, string>();

function fail(file: string, message: string): void {
  console.error(`  ✗ ${file}: ${message}`);
  errors += 1;
}

for (const entry of readdirSync(DEVICES_DIR)) {
  if (!entry.endsWith(".json")) continue;

  const filePath = path.join(DEVICES_DIR, entry);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    fail(entry, `not valid JSON — ${(error as Error).message}`);
    continue;
  }

  const parsed = catalogFileSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 10)) {
      fail(entry, `${issue.path.join(".") || "(root)"} — ${issue.message}`);
    }
    continue;
  }

  for (const model of parsed.data.models) {
    modelCount += 1;

    const existing = slugs.get(model.slug);
    if (existing) {
      fail(entry, `duplicate slug "${model.slug}" (also in ${existing})`);
    }
    slugs.set(model.slug, entry);

    // A rack-mounted type with no height would silently render as 1U; better to
    // make the contributor state it.
    if (model.uHeight === 0 && model.typeSlug === "server") {
      fail(entry, `"${model.slug}" is a server with uHeight 0`);
    }

    if (
      model.powerIdleW != null &&
      model.powerMaxW != null &&
      model.powerIdleW > model.powerMaxW
    ) {
      fail(entry, `"${model.slug}" idle draw exceeds its max draw`);
    }

    const specKindMismatch =
      model.defaultSpecs &&
      model.typeSlug === "switch" &&
      model.defaultSpecs.kind !== "network";
    if (specKindMismatch) {
      fail(entry, `"${model.slug}" is a switch but its defaultSpecs are not "network"`);
    }
  }

  console.log(`  ✓ ${entry} (${parsed.data.models.length} models)`);
}

const softwareParsed = softwareFileSchema.safeParse(
  JSON.parse(readFileSync(path.join(ROOT, "software.json"), "utf8")),
);
if (!softwareParsed.success) {
  for (const issue of softwareParsed.error.issues.slice(0, 10)) {
    fail("software.json", `${issue.path.join(".")} — ${issue.message}`);
  }
} else {
  console.log(`  ✓ software.json (${softwareParsed.data.entries.length} entries)`);
}

console.log("");
if (errors > 0) {
  console.error(`Catalogue validation failed with ${errors} problem(s).`);
  process.exit(1);
}
console.log(`Catalogue OK — ${modelCount} device models.`);
