import { describe, expect, it } from "vitest";
import {
  addFaceAt,
  attachDepth,
  buildOccupancy,
  checkAttachment,
  checkPlacement,
  consumesUnits,
  descendantIds,
  describeBlockers,
  findFreeRun,
  freeRunAt,
  hasRoomAt,
  MAX_ATTACH_DEPTH,
  occupantsAt,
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

describe("what a unit still has room for", () => {
  const oneU = { uHeight: 1, widthFraction: "full" as const };

  // The reported bug: U3 of the demo rack holds a rear-mounted PDU. From the
  // front the unit looks empty, but the editor probed it with a full-width,
  // both-faces device, called it occupied, and then said so without naming
  // anything the user could see.
  it("keeps offering a unit that is taken on one face only", () => {
    const occupancy = buildOccupancy([
      device({ id: "pdu", uStart: 3, face: "rear" }),
    ]);
    expect(hasRoomAt(occupancy, 3)).toBe(true);
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBe("front");
  });

  it("keeps offering a unit that is taken on one side only", () => {
    const occupancy = buildOccupancy([
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    expect(hasRoomAt(occupancy, 3)).toBe(true);
  });

  it("stops offering a unit with nothing left", () => {
    const occupancy = buildOccupancy([device({ id: "a", uStart: 3 })]);
    expect(hasRoomAt(occupancy, 3)).toBe(false);
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBeNull();
  });

  it("prefers a full-depth mount whenever the whole unit is free", () => {
    const empty = buildOccupancy([]);
    expect(addFaceAt(rack, empty, 3, oneU, "front")).toBe("both");
    expect(addFaceAt(rack, empty, 3, oneU, "rear")).toBe("both");
  });

  it("falls back to the far face when the near one is taken", () => {
    const occupancy = buildOccupancy([
      device({ id: "patch", uStart: 3, face: "front" }),
    ]);
    // Asked from the front, but the front is spoken for.
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBe("rear");
  });

  it("will not squeeze a tall device into a one-unit gap on a free face", () => {
    const occupancy = buildOccupancy([
      device({ id: "pdu", uStart: 3, face: "rear" }),
      device({ id: "server", uStart: 4, uHeight: 2 }),
    ]);
    expect(
      addFaceAt(rack, occupancy, 3, { uHeight: 2, widthFraction: "full" }, "front"),
    ).toBeNull();
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBe("front");
  });

  it("lists every occupant of a unit, on both faces", () => {
    const occupancy = buildOccupancy([
      device({ id: "pdu", uStart: 3, face: "rear" }),
      device({ id: "patch", uStart: 3, face: "front" }),
    ]);
    expect(occupantsAt(occupancy, 3).sort()).toEqual(["patch", "pdu"]);
    expect(occupantsAt(occupancy, 9)).toEqual([]);
  });
});

describe("naming what is in the way", () => {
  const pdu = { id: "pdu", name: "Rack PDU", uStart: 3 };
  const patch = { id: "patch", name: "Patch panel", uStart: 3 };
  const shelf = { id: "shelf", name: "Disk shelf", uStart: 3 };

  it("names a single blocker and where it sits", () => {
    expect(describeBlockers(["pdu"], [pdu, patch])).toBe(
      "Rack PDU is already at U3",
    );
  });

  it("counts the rest when more than one is in the way", () => {
    expect(describeBlockers(["pdu", "patch"], [pdu, patch])).toBe(
      "Rack PDU and 1 other is already in the way",
    );
    expect(describeBlockers(["pdu", "patch", "shelf"], [pdu, patch, shelf])).toBe(
      "Rack PDU and 2 others are already in the way",
    );
  });

  it("is null when nothing is in the way, or the blocker is unknown", () => {
    expect(describeBlockers([], [pdu])).toBeNull();
    expect(describeBlockers(["ghost"], [pdu])).toBeNull();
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

  it("do not claim units when they are bolted on rather than sat on", () => {
    // A HAT on a Pi on a shelf. The whole stack rides on the shelf's one unit.
    const shelf = device({ id: "shelf", typeSlug: "shelf", uStart: 5 });
    const pi = device({
      id: "pi",
      typeSlug: "sbc",
      parentDeviceId: "shelf",
      mountStyle: "shelf",
      uStart: null,
    });
    const hat = device({
      id: "hat",
      typeSlug: "expansion-board",
      parentDeviceId: "pi",
      mountStyle: "attached",
      uStart: null,
    });

    expect(consumesUnits(hat)).toBe(false);
    expect(usedUnits([shelf, pi, hat])).toBe(1);
  });
});

describe("attachment rules", () => {
  const shelf = { id: "shelf", parentDeviceId: null, typeSlug: "shelf" };
  const pi = { id: "pi", parentDeviceId: "shelf", typeSlug: "sbc" };
  const hat = { id: "hat", parentDeviceId: "pi", typeSlug: "expansion-board" };
  const server = { id: "server", parentDeviceId: null, typeSlug: "server" };
  const all = [shelf, pi, hat, server];

  it("finds everything carried, at any depth", () => {
    expect(descendantIds("shelf", all)).toEqual(new Set(["pi", "hat"]));
    expect(descendantIds("hat", all)).toEqual(new Set());
  });

  it("counts how many hosts sit above a device", () => {
    expect(attachDepth("shelf", all)).toBe(0);
    expect(attachDepth("pi", all)).toBe(1);
    expect(attachDepth("hat", all)).toBe(2);
  });

  it("terminates on data that already contains a loop", () => {
    // Imported files are untrusted, so neither walk may rely on the shape.
    const looped = [
      { id: "a", parentDeviceId: "b", typeSlug: "sbc" },
      { id: "b", parentDeviceId: "a", typeSlug: "sbc" },
    ];
    expect(descendantIds("a", looped)).toEqual(new Set(["a", "b"]));
    expect(attachDepth("a", looped)).toBe(1);
  });

  it("allows a board on a board on a shelf", () => {
    expect(checkAttachment({ id: "hat" }, "pi", all).ok).toBe(true);
    expect(checkAttachment({ id: "pi" }, "shelf", all).ok).toBe(true);
    // A device that does not exist yet has no row and still attaches.
    expect(checkAttachment({ id: "" }, "pi", all).ok).toBe(true);
  });

  it("refuses a device mounted on itself", () => {
    expect(checkAttachment({ id: "pi" }, "pi", all).problem).toBe("self");
  });

  it("refuses a host that is already carried by the device", () => {
    // Attaching the shelf to the HAT it already carries would orphan the ring
    // from every root and make all three vanish.
    expect(checkAttachment({ id: "shelf" }, "hat", all).problem).toBe("cycle");
  });

  it("refuses a host that carries nothing", () => {
    expect(checkAttachment({ id: "pi" }, "server", all).problem).toBe("not-a-host");
    expect(checkAttachment({ id: "pi" }, "missing", all).problem).toBe("not-a-host");
  });

  it("refuses a stack deeper than anything can draw", () => {
    // shelf > pi > hat puts a second stacked board right at the cap, and
    // anything on top of that over it.
    const stacked = [
      ...all,
      { id: "hat2", parentDeviceId: "hat", typeSlug: "expansion-board" },
    ];
    const loose = { id: "loose", parentDeviceId: null, typeSlug: "expansion-board" };

    expect(checkAttachment({ id: "hat2" }, "hat", stacked).ok).toBe(true);
    expect(attachDepth("hat2", stacked)).toBe(MAX_ATTACH_DEPTH);
    expect(checkAttachment(loose, "hat2", [...stacked, loose]).problem).toBe("too-deep");
  });

  it("counts what the device already carries towards the depth", () => {
    // Moving a whole shelf onto a Pi would push its own children past the cap,
    // even though the shelf itself would only be two deep.
    expect(checkAttachment({ id: "shelf" }, "pi", all).problem).toBe("cycle");

    const detached = [
      { id: "tray", parentDeviceId: null, typeSlug: "shelf" },
      { id: "board", parentDeviceId: "tray", typeSlug: "sbc" },
      { id: "top", parentDeviceId: "board", typeSlug: "expansion-board" },
      ...all,
    ];
    expect(checkAttachment({ id: "tray" }, "hat", detached).problem).toBe("too-deep");
  });

  it("always allows detaching", () => {
    expect(checkAttachment({ id: "hat" }, null, all).ok).toBe(true);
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
