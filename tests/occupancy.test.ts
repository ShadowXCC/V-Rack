import { describe, expect, it } from "vitest";
import {
  addFaceAt,
  attachDepth,
  buildOccupancy,
  checkAttachment,
  checkPlacement,
  claimFor,
  consumesUnits,
  descendantIds,
  describeBlockers,
  deviceBox,
  findFreeRun,
  freeRunAt,
  hasRoomAt,
  MAX_ATTACH_DEPTH,
  occupantsAt,
  railLabel,
  shelfClearance,
  topOffsetToUStart,
  uStartToTopOffset,
  usedUnits,
  type OccupancyMap,
} from "@/lib/editor/occupancy";

/** Minimal shape the occupancy helpers actually read. */
function device(over: Partial<Parameters<typeof buildOccupancy>[1][number]> = {}) {
  return {
    id: "d1",
    typeSlug: "server",
    mountStyle: "rackmount",
    parentDeviceId: null,
    uStart: 1,
    uHeight: 1,
    widthFraction: "full",
    mountWidth: "19in",
    face: "both" as const,
    ...over,
  };
}

const rack = { uHeight: 12, formFactor: "19in", uNumbering: "bottom-up" as const };

describe("rack unit occupancy", () => {
  it("blocks a device that overlaps another", () => {
    const occupancy = buildOccupancy(rack, [device({ id: "a", uStart: 4, uHeight: 2 })]);
    const result = checkPlacement(rack, occupancy, {
      uStart: 5,
      uHeight: 1,
      widthFraction: "full",
      mountWidth: "19in",
      face: "both",
    });
    expect(result.ok).toBe(false);
    expect(result.problem).toBe("occupied");
    expect(result.collidesWith).toEqual(["a"]);
  });

  it("lets two half-width devices share one unit", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    const result = checkPlacement(rack, occupancy, {
      uStart: 3,
      uHeight: 1,
      widthFraction: "half-right",
      mountWidth: "19in",
      face: "both",
    });
    expect(result.ok).toBe(true);
  });

  it("still blocks two half-width devices on the same side", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    const result = checkPlacement(rack, occupancy, {
      uStart: 3,
      uHeight: 1,
      widthFraction: "half-left",
      mountWidth: "19in",
      face: "both",
    });
    expect(result.ok).toBe(false);
  });

  it("lets a front-only and a rear-only device share a unit", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "a", uStart: 6, face: "front" }),
    ]);
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 6,
        uHeight: 1,
        widthFraction: "full",
        mountWidth: "19in",
        face: "rear",
      }).ok,
    ).toBe(true);

    // ...but a both-faces device still conflicts with either of them.
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 6,
        uHeight: 1,
        widthFraction: "full",
        mountWidth: "19in",
        face: "both",
      }).ok,
    ).toBe(false);
  });

  it("refuses a device that would hang off the rack", () => {
    const occupancy = buildOccupancy(rack, []);
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 11,
        uHeight: 4,
        widthFraction: "full",
        mountWidth: "19in",
        face: "both",
      }).problem,
    ).toBe("out-of-bounds");
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 0,
        uHeight: 1,
        widthFraction: "full",
        mountWidth: "19in",
        face: "both",
      }).problem,
    ).toBe("out-of-bounds");
  });

  it("ignores the device being moved when checking its own new spot", () => {
    const occupancy = buildOccupancy(rack, 
      [device({ id: "a", uStart: 4, uHeight: 2 })],
      "a",
    );
    expect(
      checkPlacement(rack, occupancy, {
        uStart: 4,
        uHeight: 2,
        widthFraction: "full",
        mountWidth: "19in",
        face: "both",
        deviceId: "a",
      }).ok,
    ).toBe(true);
  });

  it("finds the lowest free run tall enough", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "a", uStart: 1, uHeight: 2 }),
      device({ id: "b", uStart: 3, uHeight: 1 }),
    ]);
    expect(
      findFreeRun(rack, occupancy, {
        uHeight: 2,
        widthFraction: "full",
        mountWidth: "19in",
        face: "both",
      }),
    ).toBe(4);
  });

  it("returns null when nothing fits", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "a", uStart: 1, uHeight: 12 }),
    ]);
    expect(
      findFreeRun(rack, occupancy, {
        uHeight: 1,
        widthFraction: "full",
        mountWidth: "19in",
        face: "both",
      }),
    ).toBeNull();
  });
});

describe("how much room a unit has", () => {
  const full = {
    widthFraction: "full" as const,
    mountWidth: "19in" as const,
    face: "both" as const,
  };

  // The reported bug: a 1U gap under a 2U server accepted a second 2U server,
  // because nothing asked how tall the gap actually was.
  it("stops at the device above it", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "console", uStart: 8, uHeight: 1 }),
      device({ id: "r730xd", uStart: 10, uHeight: 2 }),
    ]);
    expect(freeRunAt(rack, occupancy, 9, full)).toBe(1);
  });

  it("runs to the top of the rack when nothing is above", () => {
    expect(freeRunAt(rack, buildOccupancy(rack, []), 9, full)).toBe(4);
    expect(freeRunAt(rack, buildOccupancy(rack, []), 1, full)).toBe(12);
  });

  it("is zero on an occupied unit", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "a", uStart: 4, uHeight: 2 }),
    ]);
    expect(freeRunAt(rack, occupancy, 4, full)).toBe(0);
    expect(freeRunAt(rack, occupancy, 5, full)).toBe(0);
  });

  it("is zero outside the rack", () => {
    expect(freeRunAt(rack, buildOccupancy(rack, []), 13, full)).toBe(0);
    expect(freeRunAt(rack, buildOccupancy(rack, []), 0, full)).toBe(0);
  });

  it("ignores a neighbour that shares the unit without blocking it", () => {
    // Half-width beside half-width, and rear-only under a front-only
    // candidate: neither takes room the candidate needs, so neither shortens
    // the run compared with an empty rack.
    const empty = buildOccupancy(rack, []);

    const halfRight = {
      widthFraction: "half-right" as const,
      mountWidth: "19in" as const,
      face: "both" as const,
    };
    const halves = buildOccupancy(rack, [
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    expect(freeRunAt(rack, halves, 3, halfRight)).toBe(
      freeRunAt(rack, empty, 3, halfRight),
    );

    const front = {
      widthFraction: "full" as const,
      mountWidth: "19in" as const,
      face: "front" as const,
    };
    const rear = buildOccupancy(rack, [device({ id: "b", uStart: 6, face: "rear" })]);
    expect(freeRunAt(rack, rear, 6, front)).toBe(freeRunAt(rack, empty, 6, front));

    // ...but it does block a device that wants both faces.
    expect(freeRunAt(rack, rear, 6, full)).toBe(0);
  });
});

describe("what a unit still has room for", () => {
  const oneU = {
    uHeight: 1,
    widthFraction: "full" as const,
    mountWidth: "19in" as const,
  };

  // The reported bug: U3 of the demo rack holds a rear-mounted PDU. From the
  // front the unit looks empty, but the editor probed it with a full-width,
  // both-faces device, called it occupied, and then said so without naming
  // anything the user could see.
  it("keeps offering a unit that is taken on one face only", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "pdu", uStart: 3, face: "rear" }),
    ]);
    expect(hasRoomAt(occupancy, 3)).toBe(true);
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBe("front");
  });

  it("keeps offering a unit that is taken on one side only", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "a", uStart: 3, widthFraction: "half-left" }),
    ]);
    expect(hasRoomAt(occupancy, 3)).toBe(true);
  });

  it("stops offering a unit with nothing left", () => {
    const occupancy = buildOccupancy(rack, [device({ id: "a", uStart: 3 })]);
    expect(hasRoomAt(occupancy, 3)).toBe(false);
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBeNull();
  });

  it("prefers a full-depth mount whenever the whole unit is free", () => {
    const empty = buildOccupancy(rack, []);
    expect(addFaceAt(rack, empty, 3, oneU, "front")).toBe("both");
    expect(addFaceAt(rack, empty, 3, oneU, "rear")).toBe("both");
  });

  it("falls back to the far face when the near one is taken", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "patch", uStart: 3, face: "front" }),
    ]);
    // Asked from the front, but the front is spoken for.
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBe("rear");
  });

  it("will not squeeze a tall device into a one-unit gap on a free face", () => {
    const occupancy = buildOccupancy(rack, [
      device({ id: "pdu", uStart: 3, face: "rear" }),
      device({ id: "server", uStart: 4, uHeight: 2 }),
    ]);
    expect(
      addFaceAt(
        rack,
        occupancy,
        3,
        { uHeight: 2, widthFraction: "full", mountWidth: "19in" },
        "front",
      ),
    ).toBeNull();
    expect(addFaceAt(rack, occupancy, 3, oneU, "front")).toBe("front");
  });

  it("lists every occupant of a unit, on both faces", () => {
    const occupancy = buildOccupancy(rack, [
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
  // A shelf that takes a unit to itself; the default is covered below.
  const shelf = device({
    id: "shelf",
    typeSlug: "shelf",
    uStart: 5,
    specs: { kind: "shelf", sharesUnit: false },
  });
  const pi = (over = {}) =>
    device({
      id: "pi",
      typeSlug: "sbc",
      parentDeviceId: "shelf",
      mountStyle: "shelf",
      uStart: null,
      uHeight: 1,
      ...over,
    });

  it("claim nothing themselves — the shelf claims it for them", () => {
    // The thing on the shelf has no position of its own, but the space it
    // stands in is still gone, and it is the shelf that gives it up.
    expect(consumesUnits(shelf)).toBe(true);
    expect(consumesUnits(pi())).toBe(false);

    expect(usedUnits(rack, [shelf])).toBe(1);
    expect(usedUnits(rack, [shelf, pi()])).toBe(2);
  });

  it("make the shelf as tall as the tallest thing on it", () => {
    const nas = pi({ id: "nas", typeSlug: "nas", uHeight: 3 });
    // Three devices side by side, one of them 3U: the shelf gives up its own
    // unit plus three, not nine.
    expect(usedUnits(rack, [shelf, pi(), nas, pi({ id: "pi2" })])).toBe(4);
    expect(shelfClearance([shelf, pi(), nas])).toEqual(new Map([["shelf", 3]]));
  });

  it("reserve the units above the shelf, whichever way the rack counts", () => {
    // The direction is the whole risk here: `cellsFor` claims a numeric range,
    // and only in a bottom-up rack does a higher number mean higher up. Get it
    // wrong and a top-down rack holds the units *under* the shelf instead.
    const loaded = [shelf, pi({ uHeight: 2 })];

    const up = claimFor(rack, shelf, 2);
    expect(up).toMatchObject({ uStart: 5, uHeight: 3 });

    const down = { ...rack, uNumbering: "top-down" as const };
    expect(claimFor(down, shelf, 2)).toMatchObject({ uStart: 3, uHeight: 3 });

    // U5 is the plate either way; the clearance is U6-U7 counting up and
    // U3-U4 counting down, and both are "above the shelf" in the room.
    expect([...new Set(
      [...buildOccupancy(rack, loaded).keys()].map((c) => Number(c.split(":")[0])),
    )].sort((a, b) => a - b)).toEqual([5, 6, 7]);
    expect([...new Set(
      [...buildOccupancy(down, loaded).keys()].map((c) => Number(c.split(":")[0])),
    )].sort((a, b) => a - b)).toEqual([3, 4, 5]);
  });

  it("attributes the reserved space to the shelf, not to what is on it", () => {
    // A refusal has to name something you can see in the rack. The Pi is drawn
    // on the shelf, so "the shelf is in the way" is the answerable message.
    const occupancy = buildOccupancy(rack, [shelf, pi({ uHeight: 2 })]);
    const result = checkPlacement(rack, occupancy, {
      uStart: 6,
      uHeight: 1,
      widthFraction: "full",
      mountWidth: "19in",
      face: "both",
    });
    expect(result.ok).toBe(false);
    expect(result.collidesWith).toEqual(["shelf"]);
  });

  it("excludes a shelf's whole subtree when the shelf itself is excluded", () => {
    // Dragging a loaded shelf must not collide with the space it is currently
    // holding open for its own contents.
    const occupancy = buildOccupancy(rack, [shelf, pi({ uHeight: 2 })], "shelf");
    expect(occupancy.size).toBe(0);
  });

  it("adds no clearance for a board bolted on rather than sat on", () => {
    // A HAT shares the Pi's footprint — that is what makes it a badge rather
    // than a box — so stacking them does not make the shelf any taller.
    const hat = device({
      id: "hat",
      typeSlug: "expansion-board",
      parentDeviceId: "pi",
      mountStyle: "attached",
      uStart: null,
      uHeight: 1,
    });

    expect(consumesUnits(hat)).toBe(false);
    expect(usedUnits(rack, [shelf, pi(), hat])).toBe(2);
    expect(shelfClearance([shelf, pi(), hat])).toEqual(new Map([["shelf", 1]]));
  });

  it("counts a nested list and a flat one the same", () => {
    // A rack hands over roots with children nested; the editor hands over an
    // already-flat list whose entries still carry those children. Both have to
    // mean the same thing or one of them silently under-reports.
    const nested = [{ ...shelf, children: [pi({ uHeight: 2 })] }];
    const flat = [{ ...shelf, children: [pi({ uHeight: 2 })] }, pi({ uHeight: 2 })];

    expect(usedUnits(rack, nested)).toBe(3);
    expect(usedUnits(rack, flat)).toBe(3);
  });
});

describe("shelves sharing their unit", () => {
  const shelf = (over = {}) =>
    device({
      id: "shelf",
      typeSlug: "shelf",
      uStart: 2,
      specs: { kind: "shelf" },
      ...over,
    });
  const ups = (over = {}) =>
    device({
      id: "ups",
      typeSlug: "ups",
      parentDeviceId: "shelf",
      mountStyle: "shelf",
      uStart: null,
      uHeight: 5,
      ...over,
    });
  const units = (r: Parameters<typeof buildOccupancy>[0], list: Parameters<typeof buildOccupancy>[1]) =>
    [...new Set([...buildOccupancy(r, list).keys()].map((c) => Number(c.split(":")[0])))]
      .sort((a, b) => a - b);

  it("share by default, so a 5U UPS on a 1U shelf fills 5U", () => {
    expect(usedUnits(rack, [shelf(), ups()])).toBe(5);
    expect(units(rack, [shelf(), ups()])).toEqual([2, 3, 4, 5, 6]);
    // Specs missing entirely reads the same as not saying.
    expect(usedUnits(rack, [shelf({ specs: undefined }), ups()])).toBe(5);
  });

  it("still claim their plate when empty or holding something shorter", () => {
    expect(usedUnits(rack, [shelf()])).toBe(1);
    const sliding = shelf({ uHeight: 2 });
    expect(usedUnits(rack, [sliding, ups({ uHeight: 1 })])).toBe(2);
    // Still recorded as a host, so `buildOccupancy` orders it first.
    expect(shelfClearance([sliding, ups({ uHeight: 1 })])).toEqual(new Map([["shelf", 0]]));
  });

  it("grow upwards from the plate in a top-down rack", () => {
    const down = { ...rack, uNumbering: "top-down" as const };
    // U10 is the plate, and the UPS rises from it towards U6.
    expect(units(down, [shelf({ uStart: 10 }), ups()])).toEqual([6, 7, 8, 9, 10]);
  });

  it("take the extra unit back when told not to share", () => {
    const own = shelf({ specs: { kind: "shelf", sharesUnit: false } });
    expect(usedUnits(rack, [own, ups()])).toBe(6);
  });
});

describe("containers without rails", () => {
  it("refuses a position in a location", () => {
    // A desk has no units, so there is no such thing as being at one.
    const result = checkPlacement(
      { uHeight: 0, formFactor: "desk" },
      new Map(),
      { uStart: 1, uHeight: 1, widthFraction: "full", mountWidth: "19in", face: "both" },
    );
    expect(result.ok).toBe(false);
    expect(result.problem).toBe("not-rackable");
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
    expect(usedUnits(rack, [tower])).toBe(3);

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

/**
 * The boxes the editor draws devices in, which a drag also hit-tests a pointer
 * against to decide whether it is over something that could carry what is being
 * dragged. One function for both, so the picture and the hit-test agree.
 */
describe("device boxes", () => {
  it("measures from the top of the rack, whichever way it numbers", () => {
    const subject = { uStart: 10, uHeight: 2, widthFraction: "full" };

    // Bottom-up: U10-11 of a 12U rack is one unit down from the top.
    expect(deviceBox(rack, subject, 20)).toEqual({
      top: 20,
      height: 40,
      leftPct: 0,
      widthPct: 100,
    });

    // Top-down: U10 counts from the other end, so the same device is far down.
    expect(
      deviceBox({ ...rack, uNumbering: "top-down" }, subject, 20),
    ).toMatchObject({ top: 180, height: 40 });
  });

  it("splits the body for a device that does not span it", () => {
    expect(
      deviceBox(rack, { uStart: 1, uHeight: 1, widthFraction: "half-right" }, 20),
    ).toMatchObject({ leftPct: 50, widthPct: 50 });
    expect(
      deviceBox(rack, { uStart: 1, uHeight: 1, widthFraction: "third-center" }, 20),
    ).toMatchObject({ leftPct: (2 / 6) * 100, widthPct: (2 / 6) * 100 });
  });

  it("gives nothing a box when it is not on the rails", () => {
    expect(
      deviceBox(rack, { uStart: null, uHeight: 1, widthFraction: "full" }, 20),
    ).toBeNull();
  });

  // A width nobody recognises has to draw as something rather than collapse to
  // nothing, and `widthBounds` already falls back to full width.
  it("falls back to full width for a fraction it does not know", () => {
    expect(
      deviceBox(rack, { uStart: 1, uHeight: 1, widthFraction: "sideways" }, 20),
    ).toMatchObject({ leftPct: 0, widthPct: 100 });
  });
});

describe("mounting width", () => {
  const rack10 = { uHeight: 8, formFactor: "10in", uNumbering: "bottom-up" as const };
  const rack5 = { uHeight: 6, formFactor: "5in", uNumbering: "bottom-up" as const };
  const lack = { uHeight: 8, formFactor: "lack", uNumbering: "bottom-up" as const };
  const empty: OccupancyMap = new Map();

  function at(
    target: Parameters<typeof checkPlacement>[0],
    mountWidth: "19in" | "10in" | "5in" | "any",
    over: Partial<Parameters<typeof checkPlacement>[2]> = {},
  ) {
    return checkPlacement(target, empty, {
      uStart: 1,
      uHeight: 1,
      widthFraction: "full",
      mountWidth,
      face: "both",
      ...over,
    });
  }

  // The reported bug: a full-width 19" device could be mounted in a 10" or a
  // 5" rack, because a device's only width was a fraction of whatever rack it
  // was already in — so there was nothing to compare against the rails.
  it("refuses 19-inch gear in a 10-inch rack", () => {
    const result = at(rack10, "19in");
    expect(result.ok).toBe(false);
    expect(result.problem).toBe("too-wide");
  });

  it("refuses 19-inch gear in a 5-inch rack", () => {
    expect(at(rack5, "19in").problem).toBe("too-wide");
  });

  it("refuses 10-inch gear in a 5-inch rack", () => {
    expect(at(rack5, "10in").problem).toBe("too-wide");
  });

  // Narrower is deliberately allowed: small gear really does get bracketed
  // into a big rack, and refusing it would be an argument with the user about
  // their own hardware rather than a fact about physics.
  it("takes a 10-inch switch in a 19-inch rack", () => {
    expect(at(rack, "10in").ok).toBe(true);
  });

  it("never refuses gear that has no rack ears", () => {
    expect(at(rack5, "any").ok).toBe(true);
  });

  it("treats a LackRack as the 19 inches it is inside", () => {
    expect(at(lack, "19in").ok).toBe(true);
  });

  it("ignores the rack's own width override", () => {
    // `widthMm` means the outer width in one place and the mounting width in
    // another, so it is not something to refuse hardware over.
    const wide = { ...rack10, widthMm: 600 };
    expect(at(wide, "19in").problem).toBe("too-wide");
  });

  it("names both the gear and the rack in the refusal", () => {
    const message = at(rack10, "19in").message ?? "";
    expect(message).toContain('19"');
    expect(message).toContain('10" rack');
  });

  // Order matters. A 19" server aimed at the top of a short 10" rack is both
  // too wide and out of bounds, and "that would hang off the rack" sends the
  // user hunting for a taller gap that was never going to help.
  it("calls gear too wide before it calls it out of bounds", () => {
    expect(at(rack10, "19in", { uStart: 20 }).problem).toBe("too-wide");
  });

  it("calls gear too wide before it calls the unit occupied", () => {
    const occupancy = buildOccupancy(rack10, [
      device({ id: "a", uStart: 1, mountWidth: "10in" }),
    ]);
    const result = checkPlacement(rack10, occupancy, {
      uStart: 1,
      uHeight: 1,
      widthFraction: "full",
      mountWidth: "19in",
      face: "both",
    });
    expect(result.problem).toBe("too-wide");
  });

  it("still refuses a 0U device for its height, not its width", () => {
    expect(at(rack10, "any", { uHeight: 0 }).problem).toBe("invalid-height");
  });

  // What makes the palette grey an entry out rather than letting the server
  // refuse the click: all three have to agree that nowhere will do.
  it("offers no unit at all to gear too wide for the rack", () => {
    const placement = { widthFraction: "full" as const, mountWidth: "19in" as const };
    expect(addFaceAt(rack10, empty, 3, { ...placement, uHeight: 1 }, "front")).toBeNull();
    expect(freeRunAt(rack10, empty, 3, { ...placement, face: "both" })).toBe(0);
    expect(
      findFreeRun(rack10, empty, { ...placement, uHeight: 1, face: "both" }),
    ).toBeNull();
  });
});
