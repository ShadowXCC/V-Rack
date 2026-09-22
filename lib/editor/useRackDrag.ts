"use client";

import * as React from "react";
import type { DeviceFace, WidthFraction } from "@/lib/specs/deviceTypes";
import { canHostChildren } from "@/lib/specs/deviceTypes";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import type { DragSubject } from "./dragSubject";
import { subjectFromDevice } from "./dragSubject";
import {
  addFaceAt,
  buildOccupancy,
  checkAttachment,
  checkPlacement,
  describeBlockers,
  deviceBox,
  snapToUnit,
  uStartToTopOffset,
} from "./occupancy";

/**
 * Drag-and-drop placement for rack devices.
 *
 * Written against pointer events rather than taken from a library: placement
 * here is a constrained snap to a rack unit, a host device or the rack's lid,
 * which is a small enough problem that owning it is cheaper than owning a
 * dependency — and it lets the keyboard path be a first-class equal rather than
 * an adapter.
 *
 * One gesture serves three sources — a device already on the rails, an unplaced
 * device, and a catalogue entry dragged in from the palette — because they
 * differ only in what they are carrying. `DragSubject` is that difference, and
 * everything below is written against it rather than against a device row.
 *
 * The same validation the server runs decides whether a drop is legal, so the
 * preview never promises something the save will reject.
 */

/** How far the pointer travels before a click becomes a drag. */
const DRAG_THRESHOLD_PX = 5;

/**
 * Stands in for the id of something that has no row yet.
 *
 * `checkAttachment` reasons about the child by id — to refuse mounting it on
 * itself or on one of its own children — and a catalogue entry has neither, so
 * any id that cannot collide with a real one answers those questions correctly.
 */
const NEW_SUBJECT_ID = "__new__";

/** Where a drop would land. */
export type DropTarget =
  | {
      kind: "unit";
      uStart: number;
      /** Units from the top of the rack, for drawing the preview. */
      topOffset: number;
      face: DeviceFace;
    }
  | { kind: "host"; deviceId: string }
  | { kind: "lid" };

export interface DragState {
  subject: DragSubject;
  /** Null while the pointer is over nothing that would take it. */
  target: DropTarget | null;
  /** Where the cursor is, for the chip that follows it. Null for a keyboard move. */
  pointer: { x: number; y: number } | null;
  valid: boolean;
  message?: string;
  /** Ids of the devices standing in the way, so they can be rung in red. */
  collidesWith: string[];
}

export interface UseRackDragOptions {
  rack: LabRack;
  /** Flattened, including carried devices — the attachment rules need them all. */
  devices: LabDevice[];
  uPx: number;
  face: "front" | "rear";
  /** The rack body, which every pointer position is measured against. */
  bodyRef: React.RefObject<HTMLElement | null>;
  /** The strip above the rack. Absent where the rack has no lid to drop onto. */
  lidRef?: React.RefObject<HTMLElement | null>;
  onDrop: (subject: DragSubject, target: DropTarget) => void;
  disabled?: boolean;
}

export interface UseRackDragResult {
  drag: DragState | null;
  /** Starts a gesture. Spread onto anything that can be picked up. */
  beginDrag: (subject: DragSubject, event: React.PointerEvent) => void;
  /** Arrow-key moving for a device already on the rails. */
  keyHandler: (device: LabDevice) => (event: React.KeyboardEvent) => void;
  /** Live region text, so a move that happened without a pointer is spoken. */
  announcement: string;
  cancel: () => void;
}

export function useRackDrag({
  rack,
  devices,
  uPx,
  face,
  bodyRef,
  lidRef,
  onDrop,
  disabled = false,
}: UseRackDragOptions): UseRackDragResult {
  const [drag, setDrag] = React.useState<DragState | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  /**
   * Tears down the gesture in progress, if there is one.
   *
   * A second `pointerdown` without an intervening `pointerup` should not leave
   * two sets of listeners racing to commit different drops.
   */
  const teardown = React.useRef<(() => void) | null>(null);

  /* ----------------------------------------------------------------------- */
  /* Validation                                                              */
  /* ----------------------------------------------------------------------- */

  /** Names the offender the way the server does, rather than "it is taken". */
  const explain = React.useCallback(
    (problem: string | undefined, collidesWith: string[], fallback?: string) => {
      const who =
        problem === "occupied" ? describeBlockers(collidesWith, devices) : null;
      return who ? `Something is already mounted there — ${who}.` : fallback;
    },
    [devices],
  );

  /**
   * Validates a candidate unit for whatever is being dragged.
   *
   * A device already in the rack keeps the face it is mounted on. A catalogue
   * entry has none yet, so the face is resolved with `addFaceAt` — the same
   * call `addDeviceFromCatalog` makes — and a refusal is re-run through
   * `checkPlacement` only to recover the reason, which `addFaceAt` throws away.
   */
  const evaluateUnit = React.useCallback(
    (subject: DragSubject, topOffsetU: number): DragState => {
      const uStart = snapToUnit(rack, topOffsetU, subject.uHeight);
      const topOffset = uStartToTopOffset(rack, uStart, subject.uHeight);
      const occupancy = buildOccupancy(rack, devices, subject.id ?? undefined);
      const footprint = {
        uStart,
        uHeight: subject.uHeight,
        widthFraction: subject.widthFraction as WidthFraction,
        mountWidth: subject.mountWidth,
      };

      if (subject.face != null) {
        const result = checkPlacement(rack, occupancy, {
          ...footprint,
          face: subject.face,
          deviceId: subject.id ?? undefined,
        });
        return {
          subject,
          target: { kind: "unit", uStart, topOffset, face: subject.face },
          pointer: null,
          valid: result.ok,
          message: explain(result.problem, result.collidesWith, result.message),
          collidesWith: result.collidesWith,
        };
      }

      const resolved = addFaceAt(rack, occupancy, uStart, footprint, face);
      if (resolved) {
        return {
          subject,
          target: { kind: "unit", uStart, topOffset, face: resolved },
          pointer: null,
          valid: true,
          collidesWith: [],
        };
      }

      const why = checkPlacement(rack, occupancy, { ...footprint, face: "both" });
      return {
        subject,
        target: { kind: "unit", uStart, topOffset, face: "both" },
        pointer: null,
        valid: false,
        message: explain(why.problem, why.collidesWith, why.message),
        collidesWith: why.collidesWith,
      };
    },
    [rack, devices, face, explain],
  );

  /** Whether a device could carry what is being dragged, and why not. */
  const evaluateHost = React.useCallback(
    (subject: DragSubject, host: LabDevice): DragState => {
      const attach = checkAttachment(
        { id: subject.id ?? NEW_SUBJECT_ID },
        host.id,
        devices,
      );
      return {
        subject,
        target: { kind: "host", deviceId: host.id },
        pointer: null,
        valid: attach.ok,
        message: attach.message,
        collidesWith: attach.ok ? [] : [host.id],
      };
    },
    [devices],
  );

  /* ----------------------------------------------------------------------- */
  /* Hit-testing                                                             */
  /* ----------------------------------------------------------------------- */

  /**
   * The devices drawn in the body, which are the ones a pointer can be over.
   *
   * The same filter `EditableRack` renders with: only what is bolted to the
   * rails on the face being looked at. Carried devices are drawn on their host
   * rather than in the body, so they are not their own drop targets.
   */
  const visible = React.useMemo(
    () =>
      rack.devices.filter(
        (device) =>
          device.uStart != null &&
          device.mountStyle === "rackmount" &&
          (device.face === "both" || device.face === face),
      ),
    [rack.devices, face],
  );

  /**
   * What the pointer is over, resolved geometrically rather than by asking the
   * DOM. The boxes are already computed to draw the rack, so reusing them keeps
   * the picture and the hit-test from drifting — and means the chip following
   * the cursor cannot get in the way of the thing underneath it.
   */
  const resolve = React.useCallback(
    (subject: DragSubject, x: number, y: number, anchorU: number): DragState => {
      const miss: DragState = {
        subject,
        target: null,
        pointer: { x, y },
        valid: false,
        collidesWith: [],
      };

      // Only something new can be stood on the lid: moving a device up there
      // would take it out of the rack and into another container, which is a
      // different operation than a drag can honestly express. Asked of the
      // device rather than the model, because a bare type tile has no model
      // either and is just as new.
      const lid = lidRef?.current?.getBoundingClientRect();
      if (subject.device == null && lid && inside(lid, x, y)) {
        return { ...miss, target: { kind: "lid" }, valid: true };
      }

      const body = bodyRef.current?.getBoundingClientRect();
      if (!body) return miss;

      for (const host of visible) {
        if (host.id === subject.id) continue;
        if (!canHostChildren(host.typeSlug)) continue;
        const box = deviceBox(rack, host, uPx);
        if (!box) continue;
        const left = body.left + (box.leftPct / 100) * body.width;
        const width = (box.widthPct / 100) * body.width;
        const top = body.top + box.top;
        if (
          x >= left &&
          x <= left + width &&
          y >= top &&
          y <= top + box.height
        ) {
          return { ...evaluateHost(subject, host), pointer: { x, y } };
        }
      }

      if (!inside(body, x, y)) return miss;

      const topOffsetU = (y - body.top) / uPx - anchorU;
      return { ...evaluateUnit(subject, topOffsetU), pointer: { x, y } };
    },
    [bodyRef, lidRef, rack, uPx, visible, evaluateHost, evaluateUnit],
  );

  /* ----------------------------------------------------------------------- */
  /* Pointer                                                                 */
  /* ----------------------------------------------------------------------- */

  const cancel = React.useCallback(() => setDrag(null), []);

  /**
   * Whether a drop would actually change anything.
   *
   * Letting go where you picked something up is a click, not a move, and
   * saving it would put a pointless row in the audit log.
   */
  const isNoop = React.useCallback(
    (subject: DragSubject, target: DropTarget): boolean => {
      const device = subject.device;
      if (!device) return false;
      if (target.kind === "unit") {
        return device.parentDeviceId == null && device.uStart === target.uStart;
      }
      if (target.kind === "host") {
        return device.parentDeviceId === target.deviceId;
      }
      return false;
    },
    [],
  );

  const beginDrag = React.useCallback(
    (subject: DragSubject, event: React.PointerEvent) => {
      if (disabled) return;
      if (event.button !== 0) return;
      // The palette is a scrolling list and the rack pans under a finger, so a
      // touch drag would be fighting both. Touch keeps the two-tap flow: pick a
      // unit, then pick a model.
      if (event.pointerType === "touch") return;

      const body = bodyRef.current?.getBoundingClientRect();
      if (!body) return;

      teardown.current?.();

      const startX = event.clientX;
      const startY = event.clientY;

      /**
       * How far below the top of the subject the pointer is, in units.
       *
       * A device picked up off the rails keeps the spot it was grabbed by, so
       * it does not jump under the cursor. Something dragged in from the
       * palette was never a rack-sized thing to grab, so it rides centred.
       */
      const anchorU =
        subject.device?.uStart != null
          ? (startY - body.top) / uPx -
            uStartToTopOffset(rack, subject.device.uStart, subject.uHeight)
          : subject.uHeight / 2;

      let active = false;
      // The drop reads this rather than the React state it mirrors: a state
      // updater runs during render, where telling the parent to save would be
      // an update to a component React is not rendering — and an updater it
      // chose to run twice would save twice.
      let latest: DragState | null = null;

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
        latest = resolve(subject, moveEvent.clientX, moveEvent.clientY, anchorU);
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
        // palette or a select in the rack, neither of which the user asked
        // for by dragging. Swallowed for exactly one event.
        swallowNextClick();

        if (!current?.target) return;
        if (!current.valid) {
          setAnnouncement(current.message ?? "That position is not free.");
          return;
        }
        if (isNoop(subject, current.target)) return;

        onDrop(subject, current.target);
        setAnnouncement(describeDrop(subject, current.target, devices));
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

      // Stops the floor's pan handler from also claiming this gesture. Note
      // that `preventDefault` is deliberately not called here — it would cost
      // the click the two-tap flow depends on.
      event.stopPropagation();
    },
    [disabled, bodyRef, rack, uPx, resolve, isNoop, onDrop, devices],
  );

  /* ----------------------------------------------------------------------- */
  /* Keyboard                                                                */
  /* ----------------------------------------------------------------------- */

  const keyHandler = React.useCallback(
    (device: LabDevice) => (event: React.KeyboardEvent) => {
      if (disabled) return;
      if (device.uStart == null || device.mountStyle !== "rackmount") return;

      const subject = subjectFromDevice(device);
      const active =
        drag?.subject.id === device.id && drag.target?.kind === "unit"
          ? drag
          : null;
      const currentTop =
        active?.target?.kind === "unit"
          ? active.target.topOffset
          : uStartToTopOffset(rack, device.uStart, device.uHeight);

      // Arrow keys move by a unit, shift by the device's own height — the same
      // two gestures a pointer drag gives you, without the pointer.
      const step = event.shiftKey ? device.uHeight : 1;

      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const next =
          event.key === "ArrowUp" ? currentTop - step : currentTop + step;
        const state = evaluateUnit(subject, next);
        setDrag(state);
        const uStart =
          state.target?.kind === "unit" ? state.target.uStart : device.uStart;
        setAnnouncement(
          state.valid
            ? `U${uStart}. Press Enter to place.`
            : `U${uStart} blocked: ${state.message}`,
        );
        return;
      }

      if (event.key === "Enter" && active?.target) {
        event.preventDefault();
        if (active.valid && !isNoop(subject, active.target)) {
          onDrop(subject, active.target);
          const uStart =
            active.target.kind === "unit" ? active.target.uStart : null;
          setAnnouncement(`${device.name} placed at U${uStart}.`);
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
    [disabled, drag, rack, evaluateUnit, isNoop, onDrop, cancel],
  );

  return { drag, beginDrag, keyHandler, announcement, cancel };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function inside(rect: DOMRect, x: number, y: number): boolean {
  return (
    x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  );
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
function swallowNextClick() {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener("click", swallow, true);
  window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
}

function describeDrop(
  subject: DragSubject,
  target: DropTarget,
  devices: LabDevice[],
): string {
  if (target.kind === "lid") return `${subject.name} placed on top.`;
  if (target.kind === "host") {
    const host = devices.find((device) => device.id === target.deviceId);
    return `${subject.name} mounted on ${host?.name ?? "the host"}.`;
  }
  return subject.id == null
    ? `${subject.name} added at U${target.uStart}.`
    : `${subject.name} moved to U${target.uStart}.`;
}

export type { WidthFraction };
