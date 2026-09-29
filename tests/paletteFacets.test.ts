import { describe, expect, it } from "vitest";
import { catalogModels } from "@/lib/catalog";
import { catalogModelSchema, type CatalogModel } from "@/lib/catalog/schema";
import {
  MAX_OPEN_FACETS,
  PALETTE_FACETS,
  bandOf,
  facetDef,
  type Band,
  type FacetId,
} from "@/lib/catalog/facets";
import {
  applyChoice,
  chosenFacets,
  matchesModel,
  openFacets,
  paletteFilter,
  pruneChoices,
  removeChoice,
  type FacetChoices,
} from "@/lib/catalog/paletteFilter";

const models = catalogModels();

/** The models these choices leave on screen, by the same path the palette uses. */
function candidates(choices: FacetChoices): CatalogModel[] {
  const filter = paletteFilter("", choices);
  return models.filter((model) => matchesModel(model, filter));
}

/** Which facets are offered, uncapped, so a later one can be asserted on. */
function offered(choices: FacetChoices, limit = 99): string[] {
  return openFacets(candidates(choices), paletteFilter("", choices), limit).map(
    (facet) => facet.id,
  );
}

/** One offered facet, by id. */
function facetOn(choices: FacetChoices, id: FacetId) {
  return openFacets(candidates(choices), paletteFilter("", choices), 99).find(
    (facet) => facet.id === id,
  );
}

describe("the registry itself", () => {
  // `pruneChoices` settles answers in registry order and judges each against the
  // ones above it. A facet that required something below it would be judged
  // before its own prerequisite existed, and would be dropped every time.
  it("only ever requires a facet listed before it", () => {
    const seen = new Set<string>();
    for (const def of PALETTE_FACETS) {
      for (const need of def.requires ?? []) {
        expect(seen, `${def.id} requires ${need}`).toContain(need);
      }
      seen.add(def.id);
    }
  });

  it("gives every facet a distinct id", () => {
    const ids = PALETTE_FACETS.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("which facets the palette offers", () => {
  // The whole progressive requirement, in one assertion: nothing else shows its
  // face until a category has been picked.
  it("asks only for a category to begin with", () => {
    expect(offered({})).toEqual(["category"]);
  });

  it("lists the categories widest-first, the way the palette groups them", () => {
    const category = facetOn({}, "category")!;
    const slugs = category.options.map((option) => option.value);
    expect(slugs).toContain("network");
    expect(slugs).toContain("compute");
    expect(slugs[0]).toBe("compute");
  });

  // Relevance falling out of the data rather than a maintained table: a stack of
  // switches has a management level and no CPU brand, so one question gets asked
  // and the other does not.
  it("asks a category's own questions and skips the ones it cannot answer", () => {
    const network = offered({ category: ["network"] });
    expect(network).toContain("type");
    expect(network).toContain("managed");
    expect(network).toContain("portCount");
    expect(network).not.toContain("cpuBrand");
    expect(network).not.toContain("pduStyle");

    const compute = offered({ category: ["compute"] });
    expect(compute).toContain("cpuBrand");
    expect(compute).not.toContain("managed");
    expect(compute).not.toContain("portCount");
  });

  it("holds RU height back until a device type is picked", () => {
    expect(offered({ category: ["network"] })).not.toContain("ru");
    expect(offered({ category: ["network"], type: ["switch"] })).toContain("ru");
  });

  it("never re-asks something already answered", () => {
    expect(offered({ category: ["power"] })).not.toContain("category");
  });

  // A one-sided flag earns its row precisely because not every candidate can
  // answer it. This is the case a plain "two or more values" rule would lose.
  it("offers a one-sided flag when some candidates cannot answer it", () => {
    const choices: FacetChoices = { category: ["network"] };
    const fanless = facetOn(choices, "fanless");

    expect(fanless).toBeDefined();
    expect(fanless!.options).toHaveLength(1);

    const [only] = fanless!.options;
    expect(only!.label).toBe("Fanless");
    expect(only!.count).toBeGreaterThan(5);
    expect(only!.count).toBeLessThan(candidates(choices).length);
  });

  // Asserted against fixtures rather than the catalogue, so it still means
  // something the day a second UPS topology is added.
  it("says nothing when every candidate would give the same answer", () => {
    const same = ["a", "b", "c"].map((suffix) =>
      catalogModelSchema.parse({
        slug: `fixture-${suffix}`,
        vendor: "Fixture",
        model: `Fixture ${suffix}`,
        typeSlug: "switch",
        uHeight: 1,
        defaultSpecs: { kind: "network", managed: "l3" },
      }),
    );
    const choices: FacetChoices = { category: ["network"] };
    const ids = openFacets(same, paletteFilter("", choices), 99).map((f) => f.id);

    // Every fixture is an l3 switch of the same height from the same vendor, so
    // none of those questions would change the list.
    expect(ids).not.toContain("managed");
    expect(ids).not.toContain("vendor");
    expect(ids).not.toContain("ru");
    expect(ids).not.toContain("type");
  });

  it("caps how many it asks at once", () => {
    const choices: FacetChoices = { category: ["network"] };
    const capped = openFacets(candidates(choices), paletteFilter("", choices));
    expect(capped).toHaveLength(MAX_OPEN_FACETS);
    // The type-specific ones sit above Vendor, so drilling down reaches them
    // rather than spending every slot on questions that apply to everything.
    expect(capped.map((f) => f.id)).toContain("managed");
  });
});

/**
 * The cloud location's palette holds nothing but cloud services, so Category
 * has one answer and is never asked. Everything that waits on it has to be
 * reachable anyway, or the drill-down would be dead in there.
 */
describe("a palette scoped to one category", () => {
  const cloud = (
    [
      ["vm", "cloud-instance", "Amazon Web Services"],
      ["bucket", "cloud-storage", "Amazon Web Services"],
      ["db", "cloud-database", "Google Cloud"],
    ] as const
  ).map(([suffix, typeSlug, vendor]) =>
    catalogModelSchema.parse({
      slug: `fixture-${suffix}`,
      vendor,
      model: `Fixture ${suffix}`,
      typeSlug,
      uHeight: 0,
      defaultSpecs: { kind: "cloud" },
    }),
  );

  it("goes straight past the category to what is left to ask", () => {
    const ids = openFacets(cloud, paletteFilter(""), 99).map((f) => f.id);
    expect(ids).not.toContain("category");
    expect(ids).toContain("type");
    expect(ids).toContain("vendor");
  });

  it("keeps a type picked there, though no category was", () => {
    const after = applyChoice(cloud, {}, "type", "cloud-storage");
    expect(after.type).toEqual(["cloud-storage"]);
  });
});

describe("the counts beside each option", () => {
  it("adds up to the candidates, for a facet all of them answer", () => {
    const category = facetOn({}, "category")!;
    const total = category.options.reduce((sum, option) => sum + option.count, 0);
    expect(total).toBe(models.length);
  });

  it("counts the models behind an option", () => {
    const vendor = facetOn({ category: ["compute"] }, "vendor")!;
    const dell = vendor.options.find((option) => option.label === "Dell");

    expect(dell).toBeDefined();
    expect(dell!.count).toBeGreaterThan(10);
  });

  it("agrees with what picking the option actually leaves", () => {
    const type = facetOn({ category: ["network"] }, "type")!;
    for (const option of type.options) {
      const left = candidates({ category: ["network"], type: [option.value] });
      expect(left).toHaveLength(option.count);
    }
  });
});

describe("banding a number too finely spread to list", () => {
  const bands: readonly Band[] = [
    { id: "low", label: "Low", min: 1, max: 10 },
    { id: "mid", label: "Mid", min: 10, max: 20 },
    { id: "high", label: "High", min: 20 },
  ];

  it("takes the minimum but not the maximum", () => {
    expect(bandOf(bands, 1)).toBe("low");
    expect(bandOf(bands, 9)).toBe("low");
    expect(bandOf(bands, 10)).toBe("mid");
    expect(bandOf(bands, 19)).toBe("mid");
    expect(bandOf(bands, 20)).toBe("high");
    expect(bandOf(bands, 10_000)).toBe("high");
  });

  it("puts a value below every band in none of them", () => {
    expect(bandOf(bands, 0)).toBeNull();
  });

  // A gap would make a switch with that many ports unreachable by any option.
  it("leaves no gap in the port-count bands", () => {
    const portCount = facetDef("portCount");

    for (let ports = 1; ports <= 128; ports++) {
      const model = catalogModelSchema.parse({
        slug: "fixture-ports",
        vendor: "Fixture",
        model: "Fixture",
        typeSlug: "switch",
        uHeight: 1,
        ports: [{ labelPrefix: "GbE", kind: "rj45", count: ports }],
        defaultSpecs: { kind: "network" },
      });
      expect(portCount.of(model), `${ports} ports`).toHaveLength(1);
    }
  });
});

describe("changing an answer", () => {
  it("keeps what still holds and drops what cannot", () => {
    const before: FacetChoices = { category: ["network"], type: ["switch"] };
    const after = applyChoice(models, before, "category", "compute");

    expect(after.category).toEqual(["compute"]);
    // A switch is not compute, so it goes.
    expect(after.type).toBeUndefined();
  });

  it("keeps a vendor that survives the new category", () => {
    // Dell makes both servers and switches, so moving between the two categories
    // is the case where a blunter "reset everything below" would lose the answer.
    const before: FacetChoices = { category: ["network"], vendor: ["Dell"] };
    const after = applyChoice(models, before, "category", "compute");

    expect(after.category).toEqual(["compute"]);
    expect(after.vendor).toEqual(["Dell"]);
  });

  it("drops a vendor the new category never had", () => {
    const before: FacetChoices = { category: ["power"], vendor: ["APC"] };
    const after = applyChoice(models, before, "category", "compute");

    expect(after.vendor).toBeUndefined();
  });

  it("drops what depended on an answer that was removed", () => {
    const chosen: FacetChoices = { category: ["network"], type: ["switch"] };
    const after = removeChoice(models, chosen, "category");

    expect(after.category).toBeUndefined();
    // `type` requires `category`, so it cannot stand on its own.
    expect(after.type).toBeUndefined();
  });

  it("cleans up a stale set of choices and then leaves it alone", () => {
    const stale: FacetChoices = {
      type: ["switch"],
      vendor: ["Nonexistent Vendor Ltd"],
    };
    const once = pruneChoices(models, stale);
    expect(once.type).toBeUndefined();
    expect(once.vendor).toBeUndefined();
    expect(pruneChoices(models, once)).toEqual(once);
  });

  it("reads the answers back in the order they were asked", () => {
    const filter = paletteFilter("", {
      vendor: ["Ubiquiti"],
      category: ["network"],
      type: ["switch"],
    });
    expect(chosenFacets(filter).map((chip) => chip.id)).toEqual([
      "category",
      "type",
      "vendor",
    ]);
    expect(chosenFacets(filter).map((chip) => chip.valueLabel)).toEqual([
      "Networking",
      "Switch",
      "Ubiquiti",
    ]);
  });
});

/**
 * How much of the catalogue each facet can actually speak for.
 *
 * A facet excludes the models that cannot answer it, so a sparse one silently
 * hides hardware. Adding a facet means adding a row here, which is the moment to
 * notice the field is filled in on six models — and a catalogue edit that guts
 * an existing facet fails loudly rather than quietly narrowing.
 *
 * Floors, not exact counts, so contributing hardware never breaks the suite.
 */
describe("what the catalogue can answer", () => {
  const floors: [FacetId, number][] = [
    ["category", 210],
    ["type", 210],
    ["ru", 210],
    ["vendor", 210],
    ["mountWidth", 210],
    ["cpuBrand", 130],
    ["managed", 36],
    ["linkSpeed", 140],
    ["portCount", 36],
    ["fanless", 15],
    ["pduStyle", 6],
    ["panelStyle", 3],
  ];

  it("has a floor recorded for every facet in the registry", () => {
    expect(floors.map(([id]) => id).sort()).toEqual(
      PALETTE_FACETS.map((def) => def.id).sort(),
    );
  });

  it.each(floors)("%s is answered by at least %i models", (id, floor) => {
    const def = facetDef(id);
    const answering = models.filter((model) => def.of(model).length > 0).length;
    expect(answering).toBeGreaterThanOrEqual(floor);
  });
});
