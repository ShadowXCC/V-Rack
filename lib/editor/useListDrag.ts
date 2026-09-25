"use client";

import * as React from "react";
import {
  DRAG_THRESHOLD_PX,
  inside,
  swallowNextClick,
} from "./pointerDrag";
import { isSameSlot, slotIndexAt } from "./slotIndex";
import { caretFor, measureTiles, type SlotCaret } from "./tiles";

/**
 * Drag-and-drop for a plain ordered list.
 *
 * The third sibling to `useRackDrag` and `useSurfaceDrag`, written the same way
 * and for the same stated reason: the three gestures share a shape and very
 * little substance, and folding them together would mean parameterising the one
 * part of each that is genuinely load-bearing. What they share — when a press
 * becomes a drag, what happens to the click afterwards, and how a laid-out row
 * of tiles is measured — lives in `pointerDrag.ts` and `tiles.ts`.
 *
 * This is the simplest of the three, and deliberately the least opinionated: it
 * knows nothing about racks or devices, only about ids in an order. A gap in a
 * list is always somewhere a thing can go, so there is no validity to check, no
 * target the server can refuse, and no host to drop onto — which is what makes
 * it usable for the floor, where the items are whole containers rather than
 * hardware.
 */

/** Something that can be picked up. The name is only ever spoken aloud. */
export interface ListDragItem {
  id: string;
  name: string;
}

export interface ListDragState {
  item: ListDragItem;
  /** The gap it would land in, from 0 to the number of items. */
  index: number | null;
  /** Where the cursor is, for the chip that follows it. Null for a keyboard move. */
  pointer: { x: number; y: number } | null;
  /** Where to draw the insertion bar. Null for a miss. */
  caret: SlotCaret | null;
}

export interface UseListDragOptions {
  /** The rows, in render order. Every index refers to this. */
  items: ListDragItem[];
  /** The element whose `data-tile-id` children are the rows. */
  containerRef: React.RefObject<HTMLElement | null>;
  onDrop: (id: string, gap: number) => void;
  disabled?: boolean;
}

export interface UseListDragResult {
  drag: ListDragState | null;
  /** Starts a gesture. Wire to `onPointerDown` on anything that can be picked up. */
  beginDrag: (item: ListDragItem, event: React.PointerEvent) => void;
  /** Arrow-key moving, for the same move without a pointer. */
  keyHandler: (item: ListDragItem) => (event: React.KeyboardEvent) => void;
  /** Live region text, so a move that happened without a pointer is spoken. */
  announcement: string;
  cancel: () => void;
}

export function useListDrag({
  items,
  containerRef,
  onDrop,
  disabled = false,
}: UseListDragOptions): UseListDragResult {
  const [drag, setDrag] = React.useState<ListDragState | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  /** Tears down the gesture in progress, if there is one. */
  const teardown = React.useRef<(() => void) | null>(null);

  const ids = React.useMemo(() => items.map((item) => item.id), [items]);

  const measure = React.useCallback(
    () => measureTiles(containerRef.current),
    [containerRef],
  );

  const resolve = React.useCallback(
    (item: ListDragItem, x: number, y: number): ListDragState => {
      const container = containerRef.current?.getBoundingClientRect();
      if (!container || !inside(container, x, y)) {
        return { item, index: null, pointer: { x, y }, caret: null };
      }

      const tiles = measure();
      const index = slotIndexAt(
        tiles.map((tile) => tile.rect),
        x,
        y,
      );

      return {
        item,
        index,
        pointer: { x, y },
        caret: caretFor(tiles, index),
      };
    },
    [containerRef, measure],
  );

  const cancel = React.useCallback(() => setDrag(null), []);

  /* ----------------------------------------------------------------------- */
  /* Pointer                                                                 */
  /* ----------------------------------------------------------------------- */

  const beginDrag = React.useCallback(
    (item: ListDragItem, event: React.PointerEvent) => {
      if (disabled) return;
      if (event.button !== 0) return;
      // The same gap the device editors carry: a touch drag would be fighting
      // the scrolling panel the list sits in. Touch keeps the keyboard path and
      // the ordinary click.
      if (event.pointerType === "touch") return;
      if (!containerRef.current) return;

      teardown.current?.();

      const startX = event.clientX;
      const startY = event.clientY;

      let active = false;
      // Read by the drop rather than the React state it mirrors: a state
      // updater runs during render, where telling the parent to save would be
      // an update to a component React is not rendering — and one it chose to
      // run twice would save twice.
      let latest: ListDragState | null = null;

      function stop() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKey);
        teardown.current = null;
        if (active) {
          document.body.style.userSelect = "";
          document.body.style.cursor = "";
        }
      }

      function onMove(moveEvent: PointerEvent) {
        if (!active) {
          const travelled = Math.hypot(
            moveEvent.clientX - startX,
            moveEvent.clientY - startY,
          );
          if (travelled < DRAG_THRESHOLD_PX) return;
          active = true;
          // Held off until here so a gesture that turns out to be a click still
          // focuses its row and still fires `onClick`.
          document.body.style.userSelect = "none";
          document.body.style.cursor = "grabbing";
        }
        moveEvent.preventDefault();
        latest = resolve(item, moveEvent.clientX, moveEvent.clientY);
        setDrag(latest);
      }

      function onCancel() {
        stop();
        setDrag(null);
      }

      function onUp() {
        const wasActive = active;
        const current = latest;
        stop();
        if (!wasActive) return;

        setDrag(null);
        // The click the browser fires next would be read as opening the row the
        // gesture started on, which is not what dragging asked for.
        swallowNextClick();

        if (current?.index == null) return;
        // Both gaps either side of where something already sits are where it
        // already sits, so letting go a pixel from where you picked up is a
        // click rather than a write to the audit log.
        if (isSameSlot(ids, item.id, current.index)) return;

        onDrop(item.id, current.index);
        setAnnouncement(
          `${item.name} moved to position ` +
            `${positionOf(ids, item.id, current.index)} of ${ids.length}.`,
        );
      }

      function onKey(keyEvent: KeyboardEvent) {
        if (keyEvent.key !== "Escape") return;
        keyEvent.preventDefault();
        stop();
        setDrag(null);
        if (active) setAnnouncement("Move cancelled.");
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKey);
      teardown.current = () => {
        stop();
        setDrag(null);
      };

      // Stops an outer handler from also claiming this gesture. Note that
      // `preventDefault` is deliberately not called — it would cost the click.
      event.stopPropagation();
    },
    [disabled, containerRef, resolve, ids, onDrop],
  );

  /* ----------------------------------------------------------------------- */
  /* Keyboard                                                                */
  /* ----------------------------------------------------------------------- */

  /**
   * Arrow keys move a row one place, Home and End send it to the ends.
   *
   * Both axis pairs are accepted, matching `useSurfaceDrag`: a list runs top to
   * bottom, but pressing the axis that does not apply is harmless rather than
   * dead.
   */
  const keyHandler = React.useCallback(
    (item: ListDragItem) => (event: React.KeyboardEvent) => {
      if (disabled) return;

      const from = ids.indexOf(item.id);
      if (from === -1) return;

      const active =
        drag?.item.id === item.id && drag.index != null ? drag : null;
      // A gesture in progress moves from where it is now; a fresh press moves
      // from where the row actually sits.
      const current = active?.index ?? from;

      const step =
        event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : event.key === "ArrowRight" || event.key === "ArrowDown"
            ? 1
            : 0;

      if (step !== 0 || event.key === "Home" || event.key === "End") {
        event.preventDefault();
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? ids.length
              : clamp(current + step, 0, ids.length);

        setDrag({
          item,
          index: next,
          pointer: null,
          caret: caretFor(measure(), next),
        });
        setAnnouncement(
          isSameSlot(ids, item.id, next)
            ? `${item.name} is already there.`
            : `${item.name}, position ${positionOf(ids, item.id, next)} of ` +
              `${ids.length}. Press Enter to place.`,
        );
        return;
      }

      if (event.key === "Enter" && active?.index != null) {
        event.preventDefault();
        if (!isSameSlot(ids, item.id, active.index)) {
          onDrop(item.id, active.index);
          setAnnouncement(
            `${item.name} placed at position ` +
              `${positionOf(ids, item.id, active.index)} of ${ids.length}.`,
          );
        }
        setDrag(null);
        return;
      }

      if (event.key === "Escape" && active) {
        event.preventDefault();
        cancel();
        setAnnouncement("Move cancelled.");
      }
    },
    [disabled, drag, ids, measure, onDrop, cancel],
  );

  return { drag, beginDrag, keyHandler, announcement, cancel };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A gap index said the way a person counts: 1-based, after the move. */
function positionOf(ids: string[], movingId: string, gap: number): number {
  const from = ids.indexOf(movingId);
  const landed = from !== -1 && gap > from ? gap - 1 : gap;
  return clamp(landed, 0, Math.max(0, ids.length - 1)) + 1;
}
