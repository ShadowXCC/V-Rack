import { describe, expect, it } from "vitest";
import {
  buildOccupancy,
  checkPlacement,
  consumesUnits,
  findFreeRun,
  freeRunAt,
  railLabel,
  topOffsetToUStart,
  uStartToTopOffset,
  usedUnits,
} from "@/lib/editor/occupancy";

/** Minimal shape the occupancy helpers actually read. */
function device(over: Partial<Parameters<typeof buildOccupancy>[0][number]> = {}) {
  return {
    id: "d1",
    typeSlug: "server",
    mountStyle: "rackmount",
    parentDeviceId: null,
    uStart: 1,
    uHeight: 1,
    widthFraction: "full",
    face: "both" as const,
    ...over,
  };
}

const rack = { uHeight: 12, formFactor: "19in", uNumbering: "bottom-up" as const };

describe("rack unit occupancy", () => {
  it("blocks a device that overlaps another", () => {
    const occupancy = buildOccupancy([device({ id: "a", uStart: 4, uHeight: 2 })]);
    const result = checkPlacement(rack, occupancy, {
      uStart: 5,
      uHeight: 1,
      widthFraction: "full",
      face: "both",
    });
    expect(result.ok).toBe(false);
    expect(result.problem).toBe("occupied");
    expect(result.collidesWith).toEqual(["a"]);
  });

  it("lets two half-width devices share one unit", () => {
    const occupancy = buildOccupancy([
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    const result = checkPlacement(rack, occupancy, {
      uStart: 3,
      uHeight: 1,
      widthFraction: "half-right",
      face: "both",
    });
    expect(result.ok).toBe(true);
  });

  it("still blocks two half-width devices on the same side", () => {
    const occupancy = buildOccupancy([
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    const result = checkPlacement(rack, occupancy, {
      uStart: 3,
      uHeight: 1,
      widthFraction: "half-left",
      face: "both",
    });
    expect(result.ok).toBe(false);
  });

  it("lets a front-only and a rear-only device share a unit", () => {
    const occupancy = buildOccupancy([
      device({ id: "a", uStart: 6, face: "front" }),
    ]);
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 6,
        uHeight: 1,
        widthFraction: "full",
        face: "rear",
      }).ok,
    ).toBe(true);

    // ...but a both-faces device still conflicts with either of them.
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 6,
        uHeight: 1,
        widthFraction: "full",
        face: "both",
      }).ok,
    ).toBe(false);
  });

  it("refuses a device that would hang off the rack", () => {
    const occupancy = buildOccupancy([]);
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 11,
        uHeight: 4,
        widthFraction: "full",
        face: "both",
      }).problem,
    ).toBe("out-of-bounds");
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 0,
        uHeight: 1,
        widthFraction: "full",
        face: "both",
      }).problem,
    ).toBe("out-of-bounds");
  });

  it("ignores the device being moved when checking its own new spot", () => {
    const occupancy = buildOccupancy(
      [device({ id: "a", uStart: 4, uHeight: 2 })],
      "a",
    );
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 4,
        uHeight: 2,
        widthFraction: "full",
        face: "both",
        deviceId: "a",
      }).ok,
    ).toBe(true);
  });

  it("finds the lowest free run tall enough", () => {
    const occupancy = buildOccupancy([
      device({ id: "a", uStart: 1, uHeight: 2 }),
      device({ id: "b", uStart: 3, uHeight: 1 }),
    ]);
    expect(
      findFreeRun(rack, occupancy, {
        uHeight: 2,
        widthFraction: "full",
        face: "both",
      }),
    ).toBe(4);
  });

  it("returns null when nothing fits", () => {
    const occupancy = buildOccupancy([
      device({ id: "a", uStart: 1, uHeight: 12 }),
    ]);
    expect(
      findFreeRun(rack, occupancy, {
        uHeight: 1,
        widthFraction: "full",
        face: "both",
      }),
    ).toBeNull();
  });
});

describe("how much room a unit has", () => {
  const full = { widthFraction: "full" as const, face: "both" as const };

  // The reported bug: a 1U gap under a 2U server accepted a second 2U server,
  // because nothing asked how tall the gap actually was.
  it("stops at the device above it", () => {
    const occupancy = buildOccupancy([
      device({ id: "console", uStart: 8, uHeight: 1 }),
      device({ id: "r730xd", uStart: 10, uHeight: 2 }),
    ]);
    expect(freeRunAt(rack, occupancy, 9, full)).toBe(1);
  });

  it("runs to the top of the rack when nothing is above", () => {
    expect(freeRunAt(rack, buildOccupancy([]), 9, full)).toBe(4);
    expect(freeRunAt(rack, buildOccupancy([]), 1, full)).toBe(12);
  });

  it("is zero on an occupied unit", () => {
    const occupancy = buildOccupancy([
      device({ id: "a", uStart: 4, uHeight: 2 }),
    ]);
    expect(freeRunAt(rack, occupancy, 4, full)).toBe(0);
    expect(freeRunAt(rack, occupancy, 5, full)).toBe(0);
  });

  it("is zero outside the rack", () => {
    expect(freeRunAt(rack, buildOccupancy([]), 13, full)).toBe(0);
    expect(freeRunAt(rack, buildOccupancy([]), 0, full)).toBe(0);
  });

  it("ignores a neighbour that shares the unit without blocking it", () => {
    // Half-width beside half-width, and rear-only under a front-only
    // candidate: neither takes room the candidate needs, so neither shortens
    // the run compared with an empty rack.
    const empty = buildOccupancy([]);

    const halfRight = { widthFraction: "half-right" as const, face: "both" as const };
    const halves = buildOccupancy([
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    expect(freeRunAt(rack, halves, 3, halfRight)).toBe(
      freeRunAt(rack, empty, 3, halfRight),
    );

    const front = { widthFraction: "full" as const, face: "front" as const };
    const rear = buildOccupancy([device({ id: "b", uStart: 6, face: "rear" })]);
    expect(freeRunAt(rack, rear, 6, front)).toBe(freeRunAt(rack, empty, 6, front));

    // ...but it does block a device that wants both faces.
    expect(freeRunAt(rack, rear, 6, full)).toBe(0);
  });
});

describe("shelf children", () => {
  it("do not claim rack units of their own", () => {
    // The requirement: a shelf enables expansion without the things on it
    // eating the rack.
    const shelf = device({ id: "shelf", typeSlug: "shelf", uStart: 5 });
    const pi = device({
      id: "pi",
      typeSlug: "sbc",
      parentDeviceId: "shelf",
      mountStyle: "shelf",
      uStart: null,
    });

    expect(consumesUnits(shelf)).toBe(true);
    expect(consumesUnits(pi)).toBe(false);
    expect(usedUnits([shelf, pi])).toBe(1);
  });

  it("counts a tower bolted into a rack, because mounting decides, not type", () => {
    const tower = device({
      id: "t",
      typeSlug: "tower-pc",
      mountStyle: "rackmount",
      uStart: 2,
      uHeight: 3,
    });
    expect(consumesUnits(tower)).toBe(true);
    expect(usedUnits([tower])).toBe(3);

    const onTheFloor = device({
      id: "t2",
      typeSlug: "tower-pc",
      mountStyle: "floor",
      uStart: null,
    });
    expect(consumesUnits(onTheFloor)).toBe(false);
  });
});

describe("unit numbering", () => {
  it("round-trips bottom-up positions", () => {
    const top = uStartToTopOffset(rack, 10, 2);
    expect(top).toBe(1);
    expect(topOffsetToUStart(rack, top, 2)).toBe(10);
  });

  it("round-trips top-down positions", () => {
    const topDown = { ...rack, uNumbering: "top-down" as const };
    const top = uStartToTopOffset(topDown, 3, 2);
    expect(top).toBe(2);
    expect(topOffsetToUStart(topDown, top, 2)).toBe(3);
  });

  it("labels rails from the correct end", () => {
    expect(railLabel(rack, 0)).toBe(12);
    expect(railLabel(rack, 11)).toBe(1);
    expect(railLabel({ ...rack, uNumbering: "top-down" }, 0)).toBe(1);
  });
});
