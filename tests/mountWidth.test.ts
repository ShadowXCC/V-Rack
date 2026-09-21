import { describe, expect, it } from "vitest";
import { catalogModels } from "@/lib/catalog";
import {
  asMountWidth,
  defaultMountWidth,
  fitsRackWidth,
  inferredMountWidth,
  mountWidthMm,
  rackMountWidth,
} from "@/lib/specs/mountWidth";

describe("what a rack's rails can take", () => {
  it("reads the class off the real mounting width, not the slug", () => {
    // A LackRack and a custom rack are both 19" across the inside, and neither
    // says so in its name.
    expect(rackMountWidth("19in")).toBe("19in");
    expect(rackMountWidth("lack")).toBe("19in");
    expect(rackMountWidth("custom")).toBe("19in");
    expect(rackMountWidth("10in")).toBe("10in");
    expect(rackMountWidth("5in")).toBe("5in");
  });

  it("says a table, a desk and the cloud impose no width at all", () => {
    for (const slug of ["table", "freestanding", "desk", "wall", "cloud", "rack-top"]) {
      expect(rackMountWidth(slug)).toBeNull();
    }
  });

  it("falls back to the lenient answer for a form factor it does not know", () => {
    // `rackFormFactor` resolves an unknown slug to the custom rack, so a rack
    // from a newer version refuses nothing rather than refusing everything.
    expect(rackMountWidth("something-new")).toBe("19in");
  });

  it("narrows a value read back from the database", () => {
    expect(asMountWidth("10in")).toBe("10in");
    expect(asMountWidth("half-left")).toBe("any");
    expect(asMountWidth(null)).toBe("any");
    expect(asMountWidth(undefined)).toBe("any");
  });

  it("has no millimetres for gear with no ears", () => {
    expect(mountWidthMm("any")).toBeNull();
    expect(mountWidthMm("19in")).toBe(450.85);
  });
});

describe("whether gear fits", () => {
  it("refuses only what is too wide", () => {
    expect(fitsRackWidth("19in", "10in")).toBe(false);
    expect(fitsRackWidth("10in", "19in")).toBe(true);
    expect(fitsRackWidth("19in", "19in")).toBe(true);
  });

  it("never refuses gear with no ears, or a rack with no rails", () => {
    expect(fitsRackWidth("any", "5in")).toBe(true);
    expect(fitsRackWidth("19in", null)).toBe(true);
  });
});

describe("the width the catalogue derives", () => {
  const models = catalogModels();

  it("gives every model a width without any file having to declare one", () => {
    expect(models.length).toBeGreaterThan(100);
    for (const model of models) {
      expect(asMountWidth(model.mountWidth)).toBe(model.mountWidth);
    }
  });

  it("treats a 0U model as earless and a full-width one as 19 inch", () => {
    expect(defaultMountWidth(0, "full")).toBe("any");
    expect(defaultMountWidth(1, "full")).toBe("19in");
  });

  // Half of 19" is 225mm and a third is 150mm. Both clear 10" rails (254mm)
  // and neither clears 5" (127mm), so 10in is the honest class for both.
  it("calls a fraction-width 1U unit a 10-inch box", () => {
    expect(defaultMountWidth(1, "half-left")).toBe("10in");
    expect(defaultMountWidth(1, "third-left")).toBe("10in");
    expect(models.find((m) => m.slug === "mikrotik-crs309-1g-8s")?.mountWidth).toBe(
      "10in",
    );
  });

  it("sells blanks, brushes and shelves in every rack width", () => {
    const anyWidth = [
      "blank-panel-1u",
      "blank-panel-2u",
      "brush-panel-1u",
      "shelf-vented-1u",
      "shelf-cantilever-1u",
      "shelf-sliding-2u",
    ];
    for (const slug of anyWidth) {
      expect(models.find((m) => m.slug === slug)?.mountWidth).toBe("any");
    }
  });

  it("still calls a 24-port patch panel 19-inch gear", () => {
    expect(models.find((m) => m.slug === "patch-panel-24-cat6")?.mountWidth).toBe(
      "19in",
    );
  });

  // The load-bearing one. If the derived default over-claimed, a 10" rack
  // would be able to hold nothing at all and the feature would read as a bug.
  it("leaves a 10-inch rack plenty it can hold", () => {
    const fits = models.filter((m) => fitsRackWidth(m.mountWidth, "10in"));
    expect(fits.length).toBeGreaterThan(10);
  });
});

describe("working out the width of a device that predates the field", () => {
  const base = {
    mountStyle: "rackmount",
    typeSlug: "server",
    uHeight: 1,
    widthFraction: "full",
  };

  it("calls full-width gear on rails 19 inch", () => {
    expect(inferredMountWidth(base)).toBe("19in");
  });

  it("calls a fraction-width unit on rails a 10-inch box", () => {
    expect(inferredMountWidth({ ...base, widthFraction: "half-left" })).toBe("10in");
  });

  it("gives anything not on rails no width at all", () => {
    expect(inferredMountWidth({ ...base, mountStyle: "shelf" })).toBe("any");
    expect(inferredMountWidth({ ...base, mountStyle: "none" })).toBe("any");
  });

  // A device row cannot be trusted to say 0U — the 0002 migration gave every
  // device at least 1U — so the type is what tells a Pi from a PowerEdge.
  it("trusts the type over the height for something with no ears", () => {
    expect(inferredMountWidth({ ...base, typeSlug: "sbc" })).toBe("any");
    expect(inferredMountWidth({ ...base, typeSlug: "mini-pc" })).toBe("any");
  });
});
