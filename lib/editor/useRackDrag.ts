"use client";

import * as React from "react";
import type { WidthFraction } from "@/lib/specs/deviceTypes";
import { asWidthFraction } from "@/lib/specs/deviceTypes";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import {
  buildOccupancy,
  checkPlacement,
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
      const occupancy = buildOccupancy(devices, device.id);
      const result = checkPlacement(rack, occupancy, {
        uStart,
        uHeight: device.uHeight,
        widthFraction: asWidthFraction(device.widthFraction),
        face: device.face,
        deviceId: device.id,
      });

      return {
        deviceId: device.id,
        topOffset: clamped,
        uStart,
        valid: result.ok,
        message: result.message,
        collidesWith: result.collidesWith,
        pointer: origin.current !== null,
      };
    },
    [rack, devices],
  );

  const cancel = React.useCallback(() => {
    origin.current = null;
    setDrag(null);
  }, []);

  /* ----------------------------------------------------------------------- */
  /* Pointer                                                                 */
  /* ----------------------------------------------------------------------- */

  React.useEffect(() => {
    if (!drag?.pointer) return;

    function onMove(event: PointerEvent) {
      const start = origin.current;
      if (!start) return;
      const deltaU = (event.clientY - start.pointerY) / uPx;
      setDrag(evaluate(start.device, Math.round(start.topOffset + deltaU)));
    }

    function onUp() {
      const start = origin.current;
      origin.current = null;
      setDrag((current) => {
        if (start && current && current.valid) {
          const originalU = topOffsetToUStart(
            rack,
            start.topOffset,
            start.device.uHeight,
          );
          if (current.uStart !== originalU) {
            onCommit(current.deviceId, current.uStart);
            setAnnouncement(
              `${start.device.name} moved to U${current.uStart}.`,
            );
          }
        } else if (current && !current.valid) {
          setAnnouncement(current.message ?? "That position is not free.");
        }
        return null;
      });
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [drag?.pointer, uPx, evaluate, onCommit, rack]);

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
        setDrag({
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
          setDrag({ ...state, pointer: false });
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
          setDrag(null);
          return;
        }

        if (event.key === "Escape" && active) {
          event.preventDefault();
          cancel();
          setAnnouncement("Move cancelled.");
        }
      },
    }),
    [disabled, drag, evaluate, face, onCommit, rack, cancel],
  );

  return { drag, dragHandlers, announcement, cancel };
}

/** Where a dragged device should be drawn, in pixels from the rack top. */
export function dragPreviewTop(drag: DragState, uPx: number): number {
  return drag.topOffset * uPx;
}

export type { WidthFraction };
