/**
 * Where a drop lands in a wrapped row of tiles.
 *
 * A rack unit can be computed — it is the pointer's distance down the rails
 * divided by the height of a unit. A surface cannot: the tiles are laid out by
 * `flex-wrap`, so where they sit is the browser's answer rather than the
 * model's, and the only honest way to ask is to measure them.
 *
 * That measurement belongs to the hook. What is here is the decision it feeds:
 * given some boxes and a point, which gap is the pointer in. Kept free of React
 * and of the DOM so it can be tested with plain numbers, because the two things
 * most likely to be wrong — a row containing a tall tile, and the off-by-one
 * when you drag something forwards past its own position — are both much easier
 * to get right against a table of cases than against a browser.
 */

/** A tile's box, in whatever coordinate space the caller is measuring in. */
export interface TileRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * How far apart two tiles' bottoms can be and still count as the same row.
 *
 * Sub-pixel layout means a row's bottoms agree to within a fraction rather than
 * exactly. Two pixels is comfortably below the gap between rows.
 */
const ROW_TOLERANCE_PX = 2;

/**
 * The gap the pointer is in, from 0 (before the first tile) to `rects.length`
 * (after the last).
 *
 * Rows are grouped by their *bottoms*, not their tops: the tiles are laid out
 * `items-end`, so a tower standing beside a switch shares a baseline with it
 * and nothing else. Grouping by top would read that row as two.
 */
export function slotIndexAt(rects: TileRect[], x: number, y: number): number {
  if (rects.length === 0) return 0;

  const rows = groupRows(rects);

  // Past the bottom of everything, which is the common case for a drop onto
  // the empty space below a short surface.
  const lastRow = rows[rows.length - 1]!;
  if (y > lastRow.bottom) return rects.length;

  // The first row the pointer has not yet fallen past. Above everything, this
  // is row 0 — dropping above the surface still means "into the first row, at
  // whatever horizontal spot you are over".
  const row = rows.find((candidate) => y <= candidate.bottom) ?? rows[0]!;

  // A row of one is the whole of the single-column list the cloud and the
  // loose bucket render, where the question is vertical rather than horizontal.
  if (row.start === row.end) {
    const only = rects[row.start]!;
    return y < (only.top + only.bottom) / 2 ? row.start : row.start + 1;
  }

  for (let i = row.start; i <= row.end; i++) {
    const rect = rects[i]!;
    if (x < (rect.left + rect.right) / 2) return i;
  }
  return row.end + 1;
}

/**
 * The list `reorderDevices` should be sent after a drop.
 *
 * The gap index and the array index disagree by one whenever something moves
 * forwards, because taking it out shifts everything after it back. Everywhere
 * that mattered used to work it out for itself; it lives here instead so there
 * is one place to be wrong and one place to test.
 *
 * An id that is not in the list is something new being added, which is a splice
 * rather than a move and needs no correction.
 */
export function reorderIds(
  ids: string[],
  movingId: string,
  gap: number,
): string[] {
  const from = ids.indexOf(movingId);
  const target = Math.max(0, Math.min(gap, ids.length));

  if (from === -1) {
    const next = [...ids];
    next.splice(target, 0, movingId);
    return next;
  }

  const next = [...ids];
  next.splice(from, 1);
  next.splice(target > from ? target - 1 : target, 0, movingId);
  return next;
}

/**
 * Whether a drop would leave the order exactly as it is.
 *
 * Both gaps either side of where something already sits are where it already
 * sits, so both are a click rather than a move. Without this, letting go a
 * pixel from where you picked up writes a row to the audit log.
 */
export function isSameSlot(ids: string[], movingId: string, gap: number) {
  const from = ids.indexOf(movingId);
  return from !== -1 && (gap === from || gap === from + 1);
}

/** Contiguous runs of tiles sharing a baseline, in layout order. */
function groupRows(rects: TileRect[]): { start: number; end: number; bottom: number }[] {
  const rows: { start: number; end: number; bottom: number }[] = [];

  for (let i = 0; i < rects.length; i++) {
    const bottom = rects[i]!.bottom;
    const current = rows[rows.length - 1];
    // `flex-wrap` fills each row in source order before starting the next, so
    // a row is always a contiguous run and a single pass is enough.
    if (current && Math.abs(bottom - current.bottom) <= ROW_TOLERANCE_PX) {
      current.end = i;
    } else {
      rows.push({ start: i, end: i, bottom });
    }
  }

  return rows;
}
