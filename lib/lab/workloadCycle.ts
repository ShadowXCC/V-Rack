/**
 * Whether re-parenting a workload would put it inside its own descendants.
 *
 * `loadLab` builds the stack by "a row with a resolvable parent is a child,
 * otherwise a root", so every row in a cycle keeps a resolvable parent and
 * none of them ever becomes a root. The loop and everything under it would
 * disappear from every view at once while staying in the database, with no row
 * left to click and undo it. Only editing can reach this — adding a workload
 * cannot, since nothing points at it yet.
 */
export function wouldCycle(
  rows: { id: string; parentId: string | null }[],
  id: string,
  parentWorkloadId: string | null,
): boolean {
  if (!parentWorkloadId) return false;

  const parentOf = new Map(rows.map((r) => [r.id, r.parentId]));

  let cursor: string | null = parentWorkloadId;
  // Bounded by the row count, so a cycle already in the data cannot spin here.
  for (let step = 0; cursor && step <= rows.length; step++) {
    if (cursor === id) return true;
    cursor = parentOf.get(cursor) ?? null;
  }
  return false;
}
