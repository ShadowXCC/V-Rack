import { describe, expect, it } from "vitest";
import {
  allowsDeviceType,
  hasFacets,
  isFiltering,
  isSearching,
  matchesDeviceType,
  matchesModel,
  paletteFilter,
} from "@/lib/catalog/paletteFilter";
import { catalogModelSchema } from "@/lib/catalog/schema";
import { DEVICE_TYPES } from "@/lib/specs/deviceTypes";

/** The generic types a query points at, by slug. */
function typesFor(query: string): string[] {
  const filter = paletteFilter(query);
  return Object.values(DEVICE_TYPES)
    .filter((type) => matchesDeviceType(type, filter))
    .map((type) => type.slug);
}

describe("what the palette is narrowing by", () => {
  it("counts an empty or blank box as no filter at all", () => {
    expect(isFiltering(paletteFilter(""))).toBe(false);
    expect(isFiltering(paletteFilter("   "))).toBe(false);
    expect(isFiltering(paletteFilter("nas"))).toBe(true);
  });

  // Text and facets are asked apart because they do different things to the
  // blank tiles, so "is anything narrowing" has to be three questions.
  it("tells a typed query apart from an answered facet", () => {
    const nothing = paletteFilter("");
    const typed = paletteFilter("nas");
    const picked = paletteFilter("", { category: ["storage"] });
    const both = paletteFilter("nas", { category: ["storage"] });

    expect([nothing, typed, picked, both].map(isSearching)).toEqual([
      false,
      true,
      false,
      true,
    ]);
    expect([nothing, typed, picked, both].map(hasFacets)).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect([nothing, typed, picked, both].map(isFiltering)).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it("ignores a facet left with no values", () => {
    expect(hasFacets(paletteFilter("", { category: [] }))).toBe(false);
  });
});

describe("matching a generic device type", () => {
  it("finds the type by its label", () => {
    expect(typesFor("firewall")).toContain("firewall");
    expect(typesFor("patch panel")).toContain("patch-panel");
  });

  it("finds the type by its slug", () => {
    expect(typesFor("sbc")).toContain("sbc");
  });

  // The reason the description is in the haystack: these are the searches
  // that come back empty-handed from the catalogue, and they are exactly the
  // ones where starting blank is the answer.
  it("finds the type by the product names in its description", () => {
    expect(typesFor("synology")).toContain("nas");
    expect(typesFor("pfsense")).toContain("firewall");
    expect(typesFor("raspberry")).toContain("sbc");
    expect(typesFor("jbod")).toContain("disk-shelf");
  });

  it("finds a whole group by its label", () => {
    const power = typesFor("power");
    expect(power).toContain("pdu");
    expect(power).toContain("ups");
  });

  it("requires every term to match", () => {
    expect(typesFor("rack server")).toContain("server");
    expect(typesFor("rack banana")).toEqual([]);
  });

  it("matches nothing on a term no type carries", () => {
    expect(typesFor("zzzznope")).toEqual([]);
  });

  it("matches everything when nothing is being searched", () => {
    expect(typesFor("")).toHaveLength(Object.keys(DEVICE_TYPES).length);
  });
});

describe("matching a catalogue model", () => {
  const model = catalogModelSchema.parse({
    slug: "dell-poweredge-r730xd",
    vendor: "Dell",
    model: "PowerEdge R730xd",
    aliases: ["R730xd"],
    typeSlug: "server",
    uHeight: 2,
  });

  it("searches vendor, model, alias and type slug alike", () => {
    for (const query of ["dell", "poweredge", "r730xd", "server"]) {
      expect(matchesModel(model, paletteFilter(query))).toBe(true);
    }
  });

  it("requires every term to match", () => {
    expect(matchesModel(model, paletteFilter("dell r730xd"))).toBe(true);
    expect(matchesModel(model, paletteFilter("dell r630"))).toBe(false);
  });

  it("keeps everything when nothing is being searched", () => {
    expect(matchesModel(model, paletteFilter(""))).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Facets                                                                     */
/* -------------------------------------------------------------------------- */

const server = catalogModelSchema.parse({
  slug: "dell-poweredge-r730xd",
  vendor: "Dell",
  model: "PowerEdge R730xd",
  typeSlug: "server",
  uHeight: 2,
  ports: [{ labelPrefix: "GbE", kind: "rj45", count: 4, speedMbps: 1000 }],
  defaultSpecs: { kind: "compute", cpu: { brand: "Intel", name: "Xeon E5-2650 v4" } },
});

const sw = catalogModelSchema.parse({
  slug: "ubiquiti-usw-pro-24-poe",
  vendor: "Ubiquiti",
  model: "USW-Pro-24-PoE",
  typeSlug: "switch",
  uHeight: 1,
  ports: [
    { labelPrefix: "GbE", kind: "rj45", count: 24, speedMbps: 1000 },
    { labelPrefix: "SFP+", kind: "sfp+", count: 2, speedMbps: 10000 },
  ],
  defaultSpecs: { kind: "network", managed: "l3", fanless: false },
});

/** A 0U desktop box, so the earless and no-rack-unit cases have a subject. */
const pi = catalogModelSchema.parse({
  slug: "raspberry-pi-5",
  vendor: "Raspberry Pi",
  model: "Raspberry Pi 5",
  typeSlug: "sbc",
  uHeight: 0,
  defaultSpecs: { kind: "compute", cpu: { brand: "Broadcom" } },
});

describe("narrowing a catalogue model by facet", () => {
  it("matches on the facets a model can answer", () => {
    expect(matchesModel(sw, paletteFilter("", { category: ["network"] }))).toBe(true);
    expect(matchesModel(sw, paletteFilter("", { type: ["switch"] }))).toBe(true);
    expect(matchesModel(sw, paletteFilter("", { ru: ["1"] }))).toBe(true);
    expect(matchesModel(sw, paletteFilter("", { vendor: ["Ubiquiti"] }))).toBe(true);
    expect(matchesModel(sw, paletteFilter("", { mountWidth: ["19in"] }))).toBe(true);
    expect(matchesModel(sw, paletteFilter("", { managed: ["l3"] }))).toBe(true);
    // The fastest network port, not the first one.
    expect(matchesModel(sw, paletteFilter("", { linkSpeed: ["10000"] }))).toBe(true);
    expect(matchesModel(sw, paletteFilter("", { portCount: ["25-48"] }))).toBe(true);
  });

  it("refuses a model that answers differently", () => {
    expect(matchesModel(sw, paletteFilter("", { category: ["compute"] }))).toBe(false);
    expect(matchesModel(sw, paletteFilter("", { ru: ["2"] }))).toBe(false);
    expect(matchesModel(sw, paletteFilter("", { vendor: ["Dell"] }))).toBe(false);
    expect(matchesModel(pi, paletteFilter("", { mountWidth: ["19in"] }))).toBe(false);
  });

  // Unknown is not a match. It is what makes a sparse facet a data problem
  // rather than a silent one.
  it("refuses a model that cannot answer at all", () => {
    expect(matchesModel(server, paletteFilter("", { managed: ["l3"] }))).toBe(false);
    expect(matchesModel(sw, paletteFilter("", { cpuBrand: ["Intel"] }))).toBe(false);
    // A switch that says `fanless: false` still cannot answer a one-sided flag.
    expect(matchesModel(sw, paletteFilter("", { fanless: ["yes"] }))).toBe(false);
  });

  it("ORs values inside a facet and ANDs across them", () => {
    const either = paletteFilter("", { vendor: ["Dell", "Ubiquiti"] });
    expect(matchesModel(server, either)).toBe(true);
    expect(matchesModel(sw, either)).toBe(true);
    expect(matchesModel(pi, either)).toBe(false);

    expect(
      matchesModel(sw, paletteFilter("", { category: ["network"], ru: ["2"] })),
    ).toBe(false);
  });

  it("applies the text and the facets together", () => {
    expect(matchesModel(sw, paletteFilter("ubiquiti", { ru: ["1"] }))).toBe(true);
    expect(matchesModel(sw, paletteFilter("dell", { ru: ["1"] }))).toBe(false);
    expect(matchesModel(sw, paletteFilter("ubiquiti", { ru: ["2"] }))).toBe(false);
  });
});

describe("which blank tiles a filter still offers", () => {
  const types = Object.values(DEVICE_TYPES);
  const allowed = (filter: Parameters<typeof allowsDeviceType>[1]) =>
    types.filter((type) => allowsDeviceType(type, filter)).map((type) => type.slug);

  it("withdraws the types a category or device type rules out", () => {
    const network = allowed(paletteFilter("", { category: ["network"] }));
    expect(network).toContain("switch");
    expect(network).toContain("firewall");
    expect(network).not.toContain("server");
    expect(network).not.toContain("ups");

    expect(allowed(paletteFilter("", { type: ["switch"] }))).toEqual(["switch"]);
  });

  // These describe a product, and a blank start is not one — it has no vendor,
  // it takes its width from the rack, and the inspector sets its height next.
  it("leaves every tile alone for a facet that cannot describe a bare type", () => {
    for (const choices of [
      { vendor: ["Ubiquiti"] },
      { ru: ["1"] },
      { mountWidth: ["19in"] },
      { managed: ["l3"] },
      { cpuBrand: ["Intel"] },
    ]) {
      expect(allowed(paletteFilter("", choices))).toHaveLength(types.length);
    }
  });

  // The whole point of the split: a query is a guess at a name, so it marks the
  // Firewall tile without withdrawing the other twenty-odd.
  it("never withdraws a tile over a typed query", () => {
    const filter = paletteFilter("pfsense");
    expect(allowed(filter)).toHaveLength(types.length);
    expect(matchesDeviceType(DEVICE_TYPES.firewall, filter)).toBe(true);
    expect(matchesDeviceType(DEVICE_TYPES.server, filter)).toBe(false);
  });

  it("offers everything when nothing has been picked", () => {
    expect(allowed(paletteFilter(""))).toHaveLength(types.length);
  });
});
