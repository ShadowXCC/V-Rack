/**
 * The parts of a pointer drag that have nothing to do with what is being
 * dragged onto.
 *
 * Placing something in a rack and rearranging something on a desk are
 * different gestures with different geometry, and each owns its own loop — but
 * they agree on when a press becomes a drag and on what happens to the click
 * that follows one. Those two are shared here rather than reimplemented,
 * because a surface that swallowed clicks a little differently from the rack
 * would be a bug nobody thinks to look for.
 */

/** How far the pointer travels before a click becomes a drag. */
export const DRAG_THRESHOLD_PX = 5;

/**
 * Stands in for the id of something that has no row yet.
 *
 * `checkAttachment` reasons about the child by id — to refuse mounting it on
 * itself or on one of its own children — and a catalogue entry has neither, so
 * any id that cannot collide with a real one answers those questions correctly.
 */
export const NEW_SUBJECT_ID = "__new__";

export function inside(
  rect: { left: number; right: number; top: number; bottom: number },
  x: number,
  y: number,
): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * Swallows the click the browser fires after a drag.
 *
 * A pointerup still produces a click when it lands on the element the gesture
 * started on, which for a palette row would add the device the user was only
 * dragging. The timeout is what keeps the listener from outliving the click and
 * eating an unrelated one: it runs after the gesture's own task, by which point
 * the click has either fired or is never going to.
 */
export function swallowNextClick() {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener("click", swallow, true);
  window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
}
