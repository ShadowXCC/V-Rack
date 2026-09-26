"use client";

import * as React from "react";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { canHostChildren, deviceType } from "@/lib/specs/deviceTypes";
import { subjectFromDevice } from "@/lib/editor/dragSubject";
import type { SurfaceDragState } from "@/lib/editor/useSurfaceDrag";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/Icon";
import { AttachedBadge } from "@/components/floor/DeviceSlot";
import { Faceplate, faceplateCounts } from "@/components/floor/Faceplate";
import { SurfaceBar } from "@/components/floor/SurfaceChrome";
import { surfaceTileSize, surfaceWidthPx } from "@/components/floor/geometry";

/**
 * A surface you can rearrange: the editing half of `SurfaceRack`.
 *
 * Deliberately the same picture as the viewer draws, down to the tile sizes
 * and the bar underneath, because the point of editing here rather than in a
 * list is that what you arrange is what other people will see. The parts that
 * would drift — the tile size rule and the surface bar — are imported from the
 * viewer's own modules rather than copied.
 *
 * What it does not share is the tile itself. An editable one needs to be
 * picked up, moved with the keyboard, dimmed while it is being dragged and
 * rung when it is a target, and threading five editor-only props through the
 * public viewer would make the viewer carry the editor's concerns.
 */

export interface EditableSurfaceProps {
  /** Null for the bucket of devices in no container at all. */
  rack: LabRack | null;
  /** What is standing on the surface, in order. */
  roots: LabDevice[];
  uPx: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddTo: (id: string) => void;
  drag: SurfaceDragState | null;
  beginDrag: (
    subject: ReturnType<typeof subjectFromDevice>,
    event: React.PointerEvent,
  ) => void;
  keyHandler: (device: LabDevice) => (event: React.KeyboardEvent) => void;
  /** The element the drag measures its tiles from. */
  surfaceRef: React.RefObject<HTMLElement | null>;
  pending?: boolean;
}

export function EditableSurface({
  rack,
  roots,
  uPx,
  selectedId,
  onSelect,
  onAddTo,
  drag,
  beginDrag,
  keyHandler,
  surfaceRef,
  pending,
}: EditableSurfaceProps) {
  const formFactor = rack?.formFactor ?? "freestanding";
  const width = surfaceWidthPx(
    { formFactor, widthMm: rack?.widthMm ?? null },
    uPx,
  );

  const hostTargetId =
    drag?.target?.kind === "host" ? drag.target.deviceId : null;

  return (
    <div
      className="relative rounded-md border border-hairline bg-surface-1 shadow-panel p-3"
      style={{ width: Math.max(180, width), minHeight: uPx * 4 }}
      role="group"
      aria-label={`${rack?.name ?? "Not in anything"}, ${roots.length} devices`}
    >
      {/* A callback rather than the ref itself: the same ref is handed to a
          `<ul>` when this location is a list rather than a surface, and React
          types an element ref to its exact element. */}
      <div
        ref={(element) => {
          surfaceRef.current = element;
        }}
        className="flex flex-wrap items-end gap-2"
      >
        {roots.map((device, index) => (
          <SurfaceTile
            key={device.id}
            device={device}
            position={index + 1}
            total={roots.length}
            uPx={uPx}
            selected={selectedId === device.id}
            dragging={drag?.subject.id === device.id}
            hostTarget={hostTargetId === device.id}
            colliding={drag?.collidesWith.includes(device.id) ?? false}
            dragValid={drag?.valid ?? false}
            pending={pending}
            onSelect={onSelect}
            onAddTo={onAddTo}
            onPointerDown={(event) => beginDrag(subjectFromDevice(device), event)}
            onKeyDown={keyHandler(device)}
          />
        ))}

        {roots.length === 0 && (
          <div className="w-full flex flex-col items-center justify-center gap-2 py-6 text-center">
            <Icon name="server" size={20} className="text-ink-muted" />
            <p className="text-xs text-ink-muted leading-relaxed max-w-xs">
              Nothing here yet. Drag something from the catalogue onto the
              surface, or click it to put it here.
            </p>
          </div>
        )}
      </div>

      {/* Where the drop would land. Drawn over the tiles rather than inserted
          between them: a real element in the gap would move the tiles, and the
          next pointermove measures the tiles to decide where the gap is — so a
          caret in the flow would be moving the thing it is measuring.
          Positioned `fixed` in the same client coordinates it was measured in,
          which saves converting to the panel's box and then being wrong about
          it the moment anything scrolls. */}
      {drag?.caret && (
        <div
          aria-hidden="true"
          className="fixed rounded-full bg-accent pointer-events-none z-40"
          style={drag.caret}
        />
      )}

      <SurfaceBar formFactor={formFactor} />
    </div>
  );
}

function SurfaceTile({
  device,
  position,
  total,
  uPx,
  selected,
  dragging,
  hostTarget,
  colliding,
  dragValid,
  pending,
  onSelect,
  onAddTo,
  onPointerDown,
  onKeyDown,
}: {
  device: LabDevice;
  position: number;
  total: number;
  uPx: number;
  selected: boolean;
  dragging: boolean;
  hostTarget: boolean;
  colliding: boolean;
  dragValid: boolean;
  pending?: boolean;
  onSelect: (id: string) => void;
  onAddTo: (id: string) => void;
  onPointerDown: (event: React.PointerEvent) => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
}) {
  const type = deviceType(device.typeSlug);
  const { width, height } = surfaceTileSize(device.typeSlug, uPx);
  const hosts = canHostChildren(device.typeSlug);

  return (
    <button
      type="button"
      data-device-id={device.id}
      /* What the drag measures. Deliberately a second attribute rather than
         reusing `data-device-id`: that one is what the admin and the tests
         locate a device by, and anything nested inside a tile that carries it
         must not be mistaken for a tile. */
      data-tile-id={device.id}
      onClick={() => onSelect(device.id)}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        // Taken before the drag handler, which owns the rest of the key
        // surface and early-returns for anything it does not move.
        if (event.key === "a" && !event.metaKey && !event.ctrlKey && hosts) {
          event.preventDefault();
          onSelect(device.id);
          onAddTo(device.id);
          return;
        }
        onKeyDown(event);
      }}
      aria-label={
        `${device.name}, ${type.label}, position ${position} of ${total}. ` +
        `Arrow keys move it, Enter places it.` +
        (hosts ? ` A mounts something on it.` : "") +
        (device.children.length > 0
          ? ` Carrying ${device.children.length}: ${device.children
              .map((child) => child.name)
              .join(", ")}.`
          : "")
      }
      aria-pressed={selected}
      className={cn(
        "vr-chassis relative rounded-[3px] overflow-hidden border border-chassis-edge/25",
        "transition-shadow hover:border-accent/50 touch-none",
        "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
        selected && "border-accent ring-2 ring-accent/40",
        // Offering to carry it reads the same way a refusal does when it cannot.
        hostTarget &&
          (dragValid ? "ring-2 ring-accent bg-accent/10" : "ring-2 ring-danger/60"),
        colliding && !hostTarget && "ring-2 ring-danger/60",
        dragging && "opacity-40",
        pending && "pointer-events-none opacity-60",
        "cursor-grab active:cursor-grabbing",
      )}
      style={{ width, height }}
    >
      {/* The counts matter: without them every plate falls back to zero ports,
          zero bays and zero outlets, so the editor drew generic art where the
          viewer draws the real thing — against this component's own claim to be
          the same picture. */}
      <Faceplate
        style={type.faceplate}
        typeSlug={device.typeSlug}
        uHeight={1}
        face="front"
        compact={uPx < 16}
        {...faceplateCounts(device)}
      />
      {/* A surface has no band above a device to draw children in, so both a
          shelf's contents and a board's HATs are badged here. */}
      <AttachedBadge device={device} compact={uPx < 16} />
      {uPx >= 18 && (
        <span className="absolute inset-x-0 bottom-0 px-1 pb-0.5 pt-2 text-[9px] leading-none truncate bg-gradient-to-t from-surface-0/85 to-transparent">
          {device.name}
        </span>
      )}
    </button>
  );
}
