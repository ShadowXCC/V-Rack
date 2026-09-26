import { describe, expect, it } from "vitest";
import { catalogModelSchema, type CatalogModel } from "@/lib/catalog/schema";
import { subjectFromCatalog, subjectFromDevice } from "@/lib/editor/dragSubject";
import type { LabDevice } from "@/lib/lab/types";

/**
 * What a dragged catalogue entry measures.
 *
 * These are the same rules `addDeviceFromCatalog` applies when it writes the
 * row, and the drop preview has to reach the same numbers or it will promise a
 * placement the save then refuses. This file is what keeps the two together:
 * if the action's rules change, these expectations have to change with them.
 */

/** Parsed through the real schema, so the width default is the real one. */
function model(over: Partial<CatalogModel> = {}): CatalogModel {
  return catalogModelSchema.parse({
    slug: "test-model",
    vendor: "Testco",
    model: "Test 100",
    typeSlug: "server",
    uHeight: 1,
    ...over,
  });
}

const rack19 = { formFactor: "19in" };
const rack10 = { formFactor: "10in" };
/**
 * A table has no rails at all, so nothing has a width to match. Note that a
 * LackRack does — its legs really are 19" apart — so it is not the example.
 */
const table = { formFactor: "table" };

describe("a catalogue entry picked up from the palette", () => {
  it("keeps a height it actually declares", () => {
    expect(subjectFromCatalog(model({ uHeight: 2 }), "server", rack19).uHeight).toBe(2);
  });

  // The trap the action documents: `??` does not fall through on 0, so reading
  // the height that way previewed every Pi as claiming no space at all.
  it("falls back to the type default for a 0U entry", () => {
    const pi = model({ typeSlug: "sbc", uHeight: 0 });
    expect(pi.uHeight).toBe(0);
    expect(subjectFromCatalog(pi, "sbc", rack19).uHeight).toBe(1);
  });

  it("keeps a width the entry declares, whatever rack it is aimed at", () => {
    const tenInch = model({ mountWidth: "10in" });
    expect(subjectFromCatalog(tenInch, "server", rack19).mountWidth).toBe("10in");
  });

  it("gives a bare type tile whatever the rack takes", () => {
    expect(subjectFromCatalog(null, "switch", rack19).mountWidth).toBe("19in");
    expect(subjectFromCatalog(null, "switch", rack10).mountWidth).toBe("10in");
    // Nothing to match, so nothing is refused for being the wrong width.
    expect(subjectFromCatalog(null, "switch", table).mountWidth).toBe("any");
    // The bucket of devices in no container at all is dragged onto too, and
    // it has no row to take a form factor from — the editor stands in the one
    // place with no rails, so this is the value that has to come back.
    expect(
      subjectFromCatalog(null, "switch", { formFactor: "freestanding" }).mountWidth,
    ).toBe("any");
    // The joke that has to keep working: a LackRack takes 19" gear.
    expect(subjectFromCatalog(null, "switch", { formFactor: "lack" }).mountWidth).toBe(
      "19in",
    );
  });

  it("takes its type from the entry rather than the tile it was clicked under", () => {
    const subject = subjectFromCatalog(model({ typeSlug: "switch" }), "server", rack19);
    expect(subject.typeSlug).toBe("switch");
  });

  it("names a bare type tile after the type", () => {
    expect(subjectFromCatalog(null, "switch", rack19).name).toBe("Switch");
    expect(subjectFromCatalog(model(), "server", rack19).name).toBe("Test 100");
  });

  /**
   * The face is the server's to decide: a unit whose rear is already taken
   * still accepts a device on its front. Leaving it null is what makes the
   * preview ask `addFaceAt` the same question the action asks.
   */
  it("arrives with no face decided", () => {
    expect(subjectFromCatalog(model(), "server", rack19).face).toBeNull();
    expect(subjectFromCatalog(model(), "server", rack19).id).toBeNull();
  });
});

describe("a device picked up off the rails", () => {
  /** Only the fields placement reads; the rest of a `LabDevice` is irrelevant. */
  const device = {
    id: "d1",
    name: "Old server",
    typeSlug: "server",
    uHeight: 2,
    widthFraction: "half-left",
    mountWidth: "19in",
    face: "front",
  } as LabDevice;

  it("carries its own measurements and the face it is mounted on", () => {
    const subject = subjectFromDevice(device);
    expect(subject).toMatchObject({
      id: "d1",
      name: "Old server",
      uHeight: 2,
      widthFraction: "half-left",
      mountWidth: "19in",
      face: "front",
      model: null,
    });
    // The row itself comes along, because the drop needs to know where the
    // device already is before deciding the move changes anything.
    expect(subject.device).toBe(device);
  });

  // Rows predate both fields, and a drag must not crash on an old lab.
  it("falls back for values an older row may not have", () => {
    const subject = subjectFromDevice({
      ...device,
      widthFraction: "sideways",
      mountWidth: "enormous",
    } as LabDevice);
    expect(subject.widthFraction).toBe("full");
    expect(subject.mountWidth).toBe("any");
  });

  // Moving a shelf moves what stands on it, so the preview has to check the
  // same claim `moveDevice` will, not just the plate.
  it("brings a loaded shelf's clearance along", () => {
    const ups = {
      id: "ups",
      typeSlug: "ups",
      parentDeviceId: "shelf",
      mountStyle: "shelf",
      uStart: null,
      uHeight: 5,
      children: [],
    } as unknown as LabDevice;
    const shelf = (sharesUnit?: boolean) =>
      ({
        ...device,
        id: "shelf",
        typeSlug: "shelf",
        uHeight: 1,
        specs: { kind: "shelf", sharesUnit },
        children: [ups],
      }) as LabDevice;

    expect(subjectFromDevice(shelf()).clearance).toBe(4);
    expect(subjectFromDevice(shelf(false)).clearance).toBe(5);
    expect(subjectFromDevice(device).clearance).toBe(0);
  });
});
