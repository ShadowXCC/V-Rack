import { describe, expect, it } from "vitest";
import {
  isSameSlot,
  reorderIds,
  slotIndexAt,
  type TileRect,
} from "@/lib/editor/slotIndex";

/**
 * The two things a surface drag can get wrong quietly.
 *
 * A row that contains a tower is taller than the switch beside it, and the
 * tiles are bottom-aligned — so their tops disagree by most of a row's height
 * while their bottoms agree exactly. Reading rows off the tops splits that row
 * in two, and the tower stops being reachable from the tile next to it.
 *
 * The other is the off-by-one: dragging something forwards past its own
 * position means the gap it is aimed at has already shifted by the time it is
 * taken out of the list.
 */

/** A flat tile, 100 wide, sitting on the given baseline. */
function tile(left: number, bottom: number, width = 100, height = 40): TileRect {
  return { left, right: left + width, top: bottom - height, bottom };
}

describe("slotIndexAt", () => {
  it("puts the first thing on an empty surface at the start", () => {
    expect(slotIndexAt([], 50, 50)).toBe(0);
  });

  describe("one row", () => {
    //  0..100   110..210   220..320, all sitting on y=100
    const row = [tile(0, 100), tile(110, 100), tile(220, 100)];

    it("flips at a tile's midpoint rather than at its edge", () => {
      // Midpoint of the middle tile is x=160. A pixel either side of it is the
      // gap before and the gap after — there is no dead zone over the tile.
      expect(slotIndexAt(row, 159, 90)).toBe(1);
      expect(slotIndexAt(row, 161, 90)).toBe(2);
    });

    it("reads the left of the first tile as the start", () => {
      expect(slotIndexAt(row, 2, 90)).toBe(0);
    });

    it("reads past the last tile as the end", () => {
      expect(slotIndexAt(row, 400, 90)).toBe(3);
    });
  });

  describe("two rows, with a tall tile in the first", () => {
    /*
     * Bottom-aligned, so the tower's top is 120px above the switch's while
     * both bottoms sit at 100. Grouping by top would make three rows.
     *
     *   ┌────┐
     *   │    │ tower  (top 0)
     *   │    │        ┌────┐
     *   └────┘        └────┘ switch (top 60)    ← both bottom 100
     *   ┌────┐  ┌────┐
     *   └────┘  └────┘                          ← both bottom 200
     */
    const rects = [
      { left: 0, right: 60, top: 0, bottom: 100 }, // tower
      tile(70, 100), //                              switch beside it
      tile(0, 200), //                               second row
      tile(110, 200),
    ];

    it("keeps a tower and the switch beside it in the same row", () => {
      // x=65 is past the tower's midpoint (30) and before the switch's (120),
      // so it is the gap between them — which only exists if they share a row.
      expect(slotIndexAt(rects, 65, 90)).toBe(1);
    });

    it("finds the second row by its own baseline", () => {
      expect(slotIndexAt(rects, 5, 190)).toBe(2);
      expect(slotIndexAt(rects, 400, 190)).toBe(4);
    });

    it("treats a pointer above everything as the first row", () => {
      expect(slotIndexAt(rects, 400, -50)).toBe(2);
    });

    it("treats a pointer below everything as the end", () => {
      expect(slotIndexAt(rects, 5, 900)).toBe(4);
    });
  });

  describe("a single column, which is what the cloud and loose lists are", () => {
    // Each row holds one tile, so the decision is vertical, not horizontal.
    const list = [tile(0, 40, 300), tile(0, 90, 300), tile(0, 140, 300)];

    it("splits a row of one at its vertical midpoint", () => {
      // Middle row spans y=50..90, so its midpoint is 70.
      expect(slotIndexAt(list, 150, 69)).toBe(1);
      expect(slotIndexAt(list, 150, 71)).toBe(2);
    });

    it("ignores where the pointer is horizontally", () => {
      expect(slotIndexAt(list, 0, 69)).toBe(1);
      expect(slotIndexAt(list, 299, 69)).toBe(1);
    });
  });
});

describe("reorderIds", () => {
  const ids = ["a", "b", "c", "d"];

  it("corrects the gap when something moves forwards past itself", () => {
    // Aiming "a" at the gap before "c" means it ends up second, not third:
    // taking it out has already shifted "b" and "c" back one.
    expect(reorderIds(ids, "a", 2)).toEqual(["b", "a", "c", "d"]);
  });

  it("does not correct the gap when something moves backwards", () => {
    expect(reorderIds(ids, "d", 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("leaves the order alone for either gap touching its own position", () => {
    expect(reorderIds(ids, "b", 1)).toEqual(ids);
    expect(reorderIds(ids, "b", 2)).toEqual(ids);
  });

  it("moves something to the very end", () => {
    expect(reorderIds(ids, "a", 4)).toEqual(["b", "c", "d", "a"]);
  });

  it("splices in an id it has never seen, which is a palette add", () => {
    expect(reorderIds(ids, "new", 2)).toEqual(["a", "b", "new", "c", "d"]);
    expect(reorderIds(ids, "new", 0)).toEqual(["new", "a", "b", "c", "d"]);
    expect(reorderIds(ids, "new", 4)).toEqual(["a", "b", "c", "d", "new"]);
  });

  it("clamps a gap that is out of range rather than leaving a hole", () => {
    expect(reorderIds(ids, "a", 99)).toEqual(["b", "c", "d", "a"]);
    expect(reorderIds(ids, "d", -3)).toEqual(["d", "a", "b", "c"]);
  });

  it("does not mutate what it was given", () => {
    const original = [...ids];
    reorderIds(ids, "a", 3);
    expect(ids).toEqual(original);
  });
});

describe("isSameSlot", () => {
  const ids = ["a", "b", "c"];

  it("calls both gaps either side of a tile its own place", () => {
    expect(isSameSlot(ids, "b", 1)).toBe(true);
    expect(isSameSlot(ids, "b", 2)).toBe(true);
  });

  it("calls anywhere else a move", () => {
    expect(isSameSlot(ids, "b", 0)).toBe(false);
    expect(isSameSlot(ids, "b", 3)).toBe(false);
  });

  it("calls something that is not in the list a move, because it is an add", () => {
    expect(isSameSlot(ids, "new", 1)).toBe(false);
  });
});
