"use client";

import type { TileRect } from "./slotIndex";

/**
 * Measuring a laid-out row of tiles, and drawing the bar that says where a drop
 * will land.
 *
 * Extracted from `useSurfaceDrag` when a second gesture needed it. Both halves
 * are about what the browser decided rather than what the model says — a tile's
 * position is `flex-wrap`'s answer, so the only honest way to ask is to
 * measure — which is why neither belongs to any one hook.
 *
 * `slotIndex.ts` holds the arithmetic these feed, kept free of the DOM so it
 * can be tested with plain numbers.
 */

/** The insertion bar, in client coordinates. */
export interface SlotCaret {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How thick the insertion bar is drawn. */
const CARET_PX = 2;

/**
 * The tiles' boxes, read fresh.
 *
 * Deliberately not cached for the length of a gesture. A panel scrolls, a
 * surface re-wraps when the window changes, and typing in a search box reflows
 * the column it sits in — any of which would leave a cached measurement
 * describing a layout that is no longer on screen.
 *
 * Matched on `data-tile-id` rather than on being a child of the container, so a
 * badge or a chip inside a tile can never be mistaken for one — and so an
 * indented list, where a carried device is a sibling of its host in the DOM,
 * gets only its roots without having to be restructured.
 */
export function measureTiles(
  container: HTMLElement | null,
): { id: string; rect: TileRect }[] {
  if (!container) return [];
  return [...container.querySelectorAll<HTMLElement>("[data-tile-id]")].map(
    (element) => {
      const box = element.getBoundingClientRect();
      return {
        id: element.dataset.tileId!,
        rect: {
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
        },
      };
    },
  );
}

/**
 * Where the insertion bar goes for a gap.
 *
 * Drawn from the same boxes the index was decided from, so the bar cannot
 * promise a position the drop does not commit. It is absolutely positioned over
 * the tiles rather than inserted into the flow: a real element in the gap would
 * change the layout, which changes the boxes, which the next pointermove
 * measures — and a caret that moves the tiles it is measuring oscillates.
 */
export function caretFor(
  tiles: { rect: TileRect }[],
  index: number,
): SlotCaret | null {
  if (tiles.length === 0) return null;

  const before = tiles[index - 1]?.rect;
  const after = tiles[index]?.rect;

  // A stack of rows that each hold one tile is a list, where the gap between
  // two things is above and below rather than left and right — so the bar lies
  // down. Read off the measurements rather than passed in, because it is the
  // layout that decides, not the caller.
  if (isColumn(tiles)) {
    const width = (after ?? before!).right - (after ?? before!).left;
    const left = (after ?? before!).left;
    const y = after
      ? before
        ? (before.bottom + after.top) / 2
        : after.top - CARET_PX
      : before!.bottom;
    return { left, top: y - CARET_PX / 2, width, height: CARET_PX };
  }

  // A vertical bar in the gap, unless the neighbours are on different rows — at
  // the end of a row the bar belongs after the last tile rather than before the
  // first of the next one.
  if (after && (!before || sameRow(before, after))) {
    const left = before ? (before.right + after.left) / 2 : after.left - CARET_PX;
    return {
      left: left - CARET_PX / 2,
      top: after.top,
      width: CARET_PX,
      height: after.bottom - after.top,
    };
  }

  const last = before ?? tiles[tiles.length - 1]!.rect;
  return {
    left: last.right,
    top: last.top,
    width: CARET_PX,
    height: last.bottom - last.top,
  };
}

export function sameRow(a: TileRect, b: TileRect): boolean {
  return Math.abs(a.bottom - b.bottom) <= 2;
}

/** Whether every row holds exactly one tile, which is what a list looks like. */
export function isColumn(tiles: { rect: TileRect }[]): boolean {
  return tiles.every(
    (tile, i) => i === 0 || !sameRow(tile.rect, tiles[i - 1]!.rect),
  );
}
