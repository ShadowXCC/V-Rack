"use client";

import * as React from "react";
import type { WidthFraction } from "@/lib/specs/deviceTypes";
import { asWidthFraction } from "@/lib/specs/deviceTypes";
import { asMountWidth } from "@/lib/specs/mountWidth";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import {
  buildOccupancy,
  checkPlacement,
  describeBlockers,
  topOffsetToUStart,
  uStartToTopOffset,
} from "./occupancy";

/**
 * Drag-and-drop placement for rack devices.
 *
 * Written against pointer events rather than taken from a library: placement
 * here is a constrained one-dimensional snap to a rack unit, which is a small
 * enough problem that owning it is cheaper than owning a dependency — and it
 * lets the keyboard path be a first-class equal rather than an adapter. Pointer
 * capture means a fast drag that leaves the rack still tracks correctly.
 *
 * The same validation the server runs (`checkPlacement`) decides whether a drop
 * is legal, so the preview never promises something the save will reject.
 */

export interface DragState {
  deviceId: string;
  /** Units from the top of the rack, snapped. */
  topOffset: number;
  uStart: number;
  valid: boolean;
  message?: string;
  collidesWith: string[];
  /** True while a pointer is down, false during a keyboard move. */
  pointer: boolean;
}

export interface UseRackDragOptions {
  rack: LabRack;
  devices: LabDevice[];
  uPx: number;
  face: "front" | "rear";
  onCommit: (deviceId: string, uStart: number) => void;
  disabled?: boolean;
}

export interface UseRackDragResult {
  drag: DragState | null;
  /** Spread onto each draggable device. */
  dragHandlers: (device: LabDevice) => {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  };
  /** Live region text so a keyboard move is announced. */
  announcement: string;
  cancel: () => void;
}

export function useRackDrag({
  rack,
  devices,
  uPx,
  face,
  onCommit,
  disabled = false,
}: UseRackDragOptions): UseRackDragResult {
  const [drag, setDrag] = React.useState<DragState | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  // `onUp` needs the position the last `pointermove` computed, but the effect
  // that owns it only re-runs when a drag starts or ends. Reading it from a ref
  // keeps the commit out of the state updater, which React is free to run
  // during render — and to run more than once.
  const dragRef = React.useRef<DragState | null>(null);
  const setDragState = React.useCallback((next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  const origin = React.useRef<{
    pointerY: number;
    topOffset: number;
    device: LabDevice;
  } | null>(null);

  /** Validates a candidate position against everything else in the rack. */
  const evaluate = React.useCallback(
    (device: LabDevice, topOffset: number): DragState => {
      const clamped = Math.max(
        0,
        Math.min(rack.uHeight - device.uHeight, topOffset),
      );
      const uStart = topOffsetToUStart(rack, clamped, device.uHeight);
      const occupancy = buildOccupancy(rack, devices, device.id);
      const result = checkPlacement(rack, occupancy, {
        uStart,
        uHeight: device.uHeight,
        widthFraction: asWidthFraction(device.widthFraction),
        mountWidth: asMountWidth(device.mountWidth),
        face: device.face,
        deviceId: device.id,
      });

      // Name the offender the way the server does. "Something is already
      // mounted there" is unanswerable when the something is on the face you
      // are not looking at, which is exactly when it is hardest to guess.
      const who =
        result.problem === "occupied"
          ? describeBlockers(result.collidesWith, devices)
          : null;

      return {
        deviceId: device.id,
        topOffset: clamped,
        uStart,
        valid: result.ok,
        message: who
          ? `Something is already mounted there — ${who}.`
          : result.message,
        collidesWith: result.collidesWith,
        pointer: origin.current !== null,
      };
    },
    [rack, devices],
  );

  const cancel = React.useCallback(() => {
    origin.current = null;
    setDragState(null);
  }, [setDragState]);

  /* ----------------------------------------------------------------------- */
  /* Pointer                                                                 */
  /* ----------------------------------------------------------------------- */

  React.useEffect(() => {
    if (!drag?.pointer) return;

    function onMove(event: PointerEvent) {
      const start = origin.current;
      if (!start) return;
      const deltaU = (event.clientY - start.pointerY) / uPx;
      setDragState(evaluate(start.device, Math.round(start.topOffset + deltaU)));
    }

    // Committing here rather than inside a `setDrag` updater is the point: an
    // updater runs during render, where telling the parent to save would be an
    // update to a component React is not rendering.
    function onUp() {
      const start = origin.current;
      const current = dragRef.current;
      origin.current = null;
      setDragState(null);
      if (!current) return;

      if (start && current.valid) {
        const originalU = topOffsetToUStart(
          rack,
          start.topOffset,
          start.device.uHeight,
        );
        if (current.uStart !== originalU) {
          onCommit(current.deviceId, current.uStart);
          setAnnouncement(`${start.device.name} moved to U${current.uStart}.`);
        }
      } else if (!current.valid) {
        setAnnouncement(current.message ?? "That position is not free.");
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [drag?.pointer, uPx, evaluate, onCommit, rack, setDragState]);

  /* ----------------------------------------------------------------------- */
  /* Handlers                                                                */
  /* ----------------------------------------------------------------------- */

  const dragHandlers = React.useCallback(
    (device: LabDevice) => ({
      onPointerDown(event: React.PointerEvent<HTMLElement>) {
        if (disabled) return;
        if (event.button !== 0) return;
        if (device.uStart == null || device.mountStyle !== "rackmount") return;
        // A device only shows on the face it is mounted on; dragging it from
        // the other face would be moving something you cannot see.
        if (device.face !== "both" && device.face !== face) return;

        const topOffset = uStartToTopOffset(rack, device.uStart, device.uHeight);
        origin.current = { pointerY: event.clientY, topOffset, device };
        setDragState({
          deviceId: device.id,
          topOffset,
          uStart: device.uStart,
          valid: true,
          collidesWith: [],
          pointer: true,
        });
        // Stops the floor's pan handler from also claiming this gesture.
        event.stopPropagation();
        event.preventDefault();
      },

      onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
        if (disabled) return;
        if (device.uStart == null || device.mountStyle !== "rackmount") return;

        const active = drag?.deviceId === device.id ? drag : null;
        const currentTop =
          active?.topOffset ??
          uStartToTopOffset(rack, device.uStart, device.uHeight);

        // Arrow keys move by a unit, shift by the device's own height — the
        // same two gestures a pointer drag gives you, without the pointer.
        const step = event.shiftKey ? device.uHeight : 1;

        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const next =
            event.key === "ArrowUp" ? currentTop - step : currentTop + step;
          const state = evaluate(device, next);
          setDragState({ ...state, pointer: false });
          setAnnouncement(
            state.valid
              ? `U${state.uStart}. Press Enter to place.`
              : `U${state.uStart} blocked: ${state.message}`,
          );
          return;
        }

        if (event.key === "Enter" && active) {
          event.preventDefault();
          if (active.valid && active.uStart !== device.uStart) {
            onCommit(device.id, active.uStart);
            setAnnouncement(`${device.name} placed at U${active.uStart}.`);
          }
          setDragState(null);
          return;
        }

        if (event.key === "Escape" && active) {
          event.preventDefault();
          cancel();
          setAnnouncement("Move cancelled.");
        }
      },
    }),
    [disabled, drag, evaluate, face, onCommit, rack, cancel, setDragState],
  );

  return { drag, dragHandlers, announcement, cancel };
}

/** Where a dragged device should be drawn, in pixels from the rack top. */
export function dragPreviewTop(drag: DragState, uPx: number): number {
  return drag.topOffset * uPx;
}

export type { WidthFraction };
