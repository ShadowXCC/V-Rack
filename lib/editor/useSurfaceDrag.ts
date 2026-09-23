"use client";

import * as React from "react";
import { canHostChildren } from "@/lib/specs/deviceTypes";
import type { LabDevice } from "@/lib/lab/types";
import type { DragSubject } from "./dragSubject";
import { subjectFromDevice } from "./dragSubject";
import { checkAttachment } from "./occupancy";
import {
  DRAG_THRESHOLD_PX,
  NEW_SUBJECT_ID,
  inside,
  swallowNextClick,
} from "./pointerDrag";
import { isSameSlot, slotIndexAt, type TileRect } from "./slotIndex";

/**
 * Drag-and-drop for a surface: a desk, a shelf, the top of a rack.
 *
 * Written as a sibling to `useRackDrag` rather than a generalisation of it.
 * The two gestures share a shape and almost none of their substance — a rack
 * drop is a constrained snap to a numbered unit that the server can refuse,
 * and a surface drop is a position in a sequence that it never can. Folding
 * them together would mean parameterising the one part of `useRackDrag` that
 * is genuinely load-bearing, and a surface is not worth that risk. What they
 * do share — when a press becomes a drag, and what happens to the click
 * afterwards — lives in `pointerDrag.ts` and is imported by both.
 *
 * The other difference is where the answer comes from. A rack unit is
 * computed; a surface tile's position is whatever `flex-wrap` decided, so it
 * has to be measured. `slotIndex.ts` holds the decision that measurement
 * feeds, so the fiddly half is testable without a browser.
 */

/** Where a drop would land. */
export type SurfaceDropTarget =
  /** A gap in the sequence, from 0 (before the first) to the number of tiles. */
  | { kind: "slot"; index: number }
  | { kind: "host"; deviceId: string };

/** The insertion bar, in client coordinates. */
export interface SlotCaret {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SurfaceDragState {
  subject: DragSubject;
  /** Null while the pointer is over nothing that would take it. */
  target: SurfaceDropTarget | null;
  /** Where the cursor is, for the chip that follows it. Null for a keyboard move. */
  pointer: { x: number; y: number } | null;
  valid: boolean;
  message?: string;
  /** The host standing in the way, so it can be rung in red. */
  collidesWith: string[];
  /** Where to draw the insertion bar. Null for a host drop or a miss. */
  caret: SlotCaret | null;
}

export interface UseSurfaceDragOptions {
  /** The devices drawn on the surface, in render order. Indices refer to this. */
  roots: LabDevice[];
  /** Flattened, including carried devices — the attachment rules need them all. */
  devices: LabDevice[];
  /** The element whose children are the tiles. Every position is measured off it. */
  surfaceRef: React.RefObject<HTMLElement | null>;
  onDrop: (subject: DragSubject, target: SurfaceDropTarget) => void;
  disabled?: boolean;
}

export interface UseSurfaceDragResult {
  drag: SurfaceDragState | null;
  /** Starts a gesture. Spread onto anything that can be picked up. */
  beginDrag: (subject: DragSubject, event: React.PointerEvent) => void;
  /** Arrow-key moving for a device already on the surface. */
  keyHandler: (device: LabDevice) => (event: React.KeyboardEvent) => void;
  /** Live region text, so a move that happened without a pointer is spoken. */
  announcement: string;
  cancel: () => void;
}

/**
 * The share of a tile's width, in the middle, that means "mount on this".
 *
 * The outer quarters stay a gap, because a surface where a hostable device
 * swallowed every drop near it would be one you could not reorder past. Half
 * is wide enough to aim at and narrow enough to get around.
 */
const HOST_BAND = 0.5;

/** How thick the insertion bar is drawn. */
const CARET_PX = 2;

export function useSurfaceDrag({
  roots,
  devices,
  surfaceRef,
  onDrop,
  disabled = false,
}: UseSurfaceDragOptions): UseSurfaceDragResult {
  const [drag, setDrag] = React.useState<SurfaceDragState | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  /** Tears down the gesture in progress, if there is one. */
  const teardown = React.useRef<(() => void) | null>(null);

  const ids = React.useMemo(() => roots.map((device) => device.id), [roots]);

  /* ----------------------------------------------------------------------- */
  /* Measuring                                                               */
  /* ----------------------------------------------------------------------- */

  /**
   * The tiles' boxes, read fresh.
   *
   * Deliberately not cached for the length of a gesture. The panel scrolls,
   * the surface re-wraps when the window changes, and typing in the palette
   * search reflows the column the surface sits in — any of which would leave a
   * cached measurement describing a layout that is no longer on screen. A
   * handful of `getBoundingClientRect` calls per move is the same trade
   * `useRackDrag.resolve` already makes.
   *
   * Matched on `data-tile-id` rather than on being a child of the container,
   * so a badge or a chip inside a tile can never be mistaken for one — and so
   * the indented list, where a carried device is a sibling of its host in the
   * DOM, gets only its roots without having to be restructured.
   */
  const measure = React.useCallback((): { id: string; rect: TileRect }[] => {
    const container = surfaceRef.current;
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
  }, [surfaceRef]);

  /**
   * Where the insertion bar goes for a gap.
   *
   * Drawn from the same boxes the index was decided from, so the bar cannot
   * promise a position the drop does not commit. It is absolutely positioned
   * over the surface rather than inserted into the flow: a real element in the
   * gap would change the layout, which changes the boxes, which the next
   * pointermove measures — and a caret that moves the tiles it is measuring
   * oscillates.
   */
  const caretFor = React.useCallback(
    (tiles: { rect: TileRect }[], index: number): SlotCaret | null => {
      if (tiles.length === 0) return null;

      const before = tiles[index - 1]?.rect;
      const after = tiles[index]?.rect;

      // A stack of rows that each hold one tile is the indented list, where
      // the gap between two things is above and below rather than left and
      // right — so the bar lies down. Read off the measurements rather than
      // passed in, because it is the layout that decides, not the caller.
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

      // A vertical bar in the gap, unless the neighbours are on different rows
      // — at the end of a row the bar belongs after the last tile rather than
      // before the first of the next one.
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
    },
    [],
  );

  /* ----------------------------------------------------------------------- */
  /* Hit-testing                                                             */
  /* ----------------------------------------------------------------------- */

  const resolve = React.useCallback(
    (subject: DragSubject, x: number, y: number): SurfaceDragState => {
      const miss: SurfaceDragState = {
        subject,
        target: null,
        pointer: { x, y },
        valid: false,
        collidesWith: [],
        caret: null,
      };

      const container = surfaceRef.current?.getBoundingClientRect();
      if (!container || !inside(container, x, y)) return miss;

      const tiles = measure();

      // Over the middle of something that could carry it. Asked before the gap
      // is worked out, because mounting is the more specific intent.
      for (const tile of tiles) {
        if (tile.id === subject.id) continue;
        const host = roots.find((device) => device.id === tile.id);
        if (!host || !canHostChildren(host.typeSlug)) continue;

        const width = tile.rect.right - tile.rect.left;
        const inset = (width * (1 - HOST_BAND)) / 2;
        if (
          x >= tile.rect.left + inset &&
          x <= tile.rect.right - inset &&
          y >= tile.rect.top &&
          y <= tile.rect.bottom
        ) {
          const attach = checkAttachment(
            { id: subject.id ?? NEW_SUBJECT_ID },
            host.id,
            devices,
          );
          return {
            subject,
            target: { kind: "host", deviceId: host.id },
            pointer: { x, y },
            valid: attach.ok,
            message: attach.message,
            collidesWith: attach.ok ? [] : [host.id],
            caret: null,
          };
        }
      }

      const index = slotIndexAt(
        tiles.map((tile) => tile.rect),
        x,
        y,
      );

      // A gap is always a legal place to stand something: a surface has no
      // rails to be the wrong size for and no unit to already be taken. The
      // server agrees — `checkPlacement` is never consulted on this path.
      return {
        subject,
        target: { kind: "slot", index },
        pointer: { x, y },
        valid: true,
        collidesWith: [],
        caret: caretFor(tiles, index),
      };
    },
    [surfaceRef, measure, caretFor, roots, devices],
  );

  /* ----------------------------------------------------------------------- */
  /* Pointer                                                                 */
  /* ----------------------------------------------------------------------- */

  const cancel = React.useCallback(() => setDrag(null), []);

  /** Whether a drop would actually change anything. */
  const isNoop = React.useCallback(
    (subject: DragSubject, target: SurfaceDropTarget): boolean => {
      const device = subject.device;
      if (!device) return false;
      if (target.kind === "host") {
        return device.parentDeviceId === target.deviceId;
      }
      // Both gaps touching a tile are where that tile already is.
      return isSameSlot(ids, device.id, target.index);
    },
    [ids],
  );

  const beginDrag = React.useCallback(
    (subject: DragSubject, event: React.PointerEvent) => {
      if (disabled) return;
      if (event.button !== 0) return;
      // The palette is a scrolling list and the surface sits in a scrolling
      // panel, so a touch drag would be fighting both. Touch keeps the two-tap
      // flow for adding; rearranging by touch is a gap, noted in the editor.
      if (event.pointerType === "touch") return;
      if (!surfaceRef.current) return;

      teardown.current?.();

      const startX = event.clientX;
      const startY = event.clientY;

      let active = false;
      // Read by the drop rather than the React state it mirrors, for the same
      // reason `useRackDrag` keeps one: a state updater runs during render,
      // where telling the parent to save would be an update to a component
      // React is not rendering — and one it chose to run twice would save twice.
      let latest: SurfaceDragState | null = null;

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
          // Held off until here so a gesture that turns out to be a click
          // still focuses its button and still fires `onClick` — which is what
          // the two-tap add flow is built on.
          document.body.style.userSelect = "none";
          document.body.style.cursor = "grabbing";
        }
        moveEvent.preventDefault();
        latest = resolve(subject, moveEvent.clientX, moveEvent.clientY);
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
        // The click the browser fires next would be read as a pick from the
        // palette or a select on the surface, neither of which the user asked
        // for by dragging. Swallowed for exactly one event.
        swallowNextClick();

        if (!current?.target) return;
        if (!current.valid) {
          setAnnouncement(current.message ?? "That will not go there.");
          return;
        }
        if (isNoop(subject, current.target)) return;

        onDrop(subject, current.target);
        setAnnouncement(describeDrop(subject, current.target, roots, devices));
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

      // Stops an outer pan handler from also claiming this gesture. Note that
      // `preventDefault` is deliberately not called here — it would cost the
      // click the two-tap flow depends on.
      event.stopPropagation();
    },
    [disabled, surfaceRef, resolve, isNoop, onDrop, roots, devices],
  );

  /* ----------------------------------------------------------------------- */
  /* Keyboard                                                                */
  /* ----------------------------------------------------------------------- */

  /**
   * Arrow keys move a tile one place, Home and End send it to the ends.
   *
   * Both axis pairs are accepted so that one handler serves the surface, where
   * the tiles wrap left to right, and the cloud and loose lists, where they
   * run top to bottom. Pressing the axis that does not apply is harmless
   * rather than dead.
   */
  const keyHandler = React.useCallback(
    (device: LabDevice) => (event: React.KeyboardEvent) => {
      if (disabled) return;

      const from = ids.indexOf(device.id);
      if (from === -1) return;

      const subject = subjectFromDevice(device);
      const active =
        drag?.subject.id === device.id && drag.target?.kind === "slot"
          ? drag
          : null;
      // A gesture in progress moves from where it is now; a fresh press moves
      // from where the device actually sits.
      const current =
        active?.target?.kind === "slot" ? active.target.index : from;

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

        const tiles = measure();
        setDrag({
          subject,
          target: { kind: "slot", index: next },
          pointer: null,
          valid: true,
          collidesWith: [],
          caret: caretFor(tiles, next),
        });
        setAnnouncement(
          isSameSlot(ids, device.id, next)
            ? `${device.name} is already there.`
            : `${device.name}, position ${positionOf(ids, device.id, next)} of ` +
              `${ids.length}. Press Enter to place.`,
        );
        return;
      }

      if (event.key === "Enter" && active?.target) {
        event.preventDefault();
        if (active.valid && !isNoop(subject, active.target)) {
          onDrop(subject, active.target);
          setAnnouncement(
            `${device.name} placed at position ` +
              `${positionOf(ids, device.id, (active.target as { index: number }).index)} of ${ids.length}.`,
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
    [disabled, drag, ids, measure, caretFor, isNoop, onDrop, cancel],
  );

  return { drag, beginDrag, keyHandler, announcement, cancel };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sameRow(a: TileRect, b: TileRect): boolean {
  return Math.abs(a.bottom - b.bottom) <= 2;
}

/** Whether every row holds exactly one tile, which is what a list looks like. */
function isColumn(tiles: { rect: TileRect }[]): boolean {
  return tiles.every(
    (tile, i) => i === 0 || !sameRow(tile.rect, tiles[i - 1]!.rect),
  );
}

/** A gap index said the way a person counts: 1-based, after the move. */
function positionOf(ids: string[], movingId: string, gap: number): number {
  const from = ids.indexOf(movingId);
  const landed = from !== -1 && gap > from ? gap - 1 : gap;
  return clamp(landed, 0, Math.max(0, ids.length - 1)) + 1;
}

function describeDrop(
  subject: DragSubject,
  target: SurfaceDropTarget,
  roots: LabDevice[],
  devices: LabDevice[],
): string {
  if (target.kind === "host") {
    const host = devices.find((device) => device.id === target.deviceId);
    return `${subject.name} mounted on ${host?.name ?? "the host"}.`;
  }
  const ids = roots.map((device) => device.id);
  const total = subject.id == null ? ids.length + 1 : ids.length;
  const place = positionOf(ids, subject.id ?? "", target.index);
  return subject.id == null
    ? `${subject.name} added at position ${place} of ${total}.`
    : `${subject.name} moved to position ${place} of ${total}.`;
}
