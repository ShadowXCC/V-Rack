import { describe, expect, it } from "vitest";
import {
  isFiltering,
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
