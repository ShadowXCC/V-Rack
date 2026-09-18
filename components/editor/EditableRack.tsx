"use client";

import * as React from "react";
import { deviceType } from "@/lib/specs/deviceTypes";
import { asWidthFraction } from "@/lib/specs/deviceTypes";
import {
  buildOccupancy,
  checkPlacement,
  railLabel,
  uStartToTopOffset,
  widthBounds,
} from "@/lib/editor/occupancy";
import { useRackDrag } from "@/lib/editor/useRackDrag";
import type { LabRack } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Faceplate } from "@/components/floor/Faceplate";
import { rackGeometry } from "@/components/floor/geometry";
import { Icon } from "@/components/ui/Icon";

/**
 * The rack as an editing surface.
 *
 * Devices can be dragged between units with a pointer or moved with the arrow
 * keys; both paths run the same validation and the same commit, so neither is
 * a second-class fallback. Free units are drop targets in their own right, so
 * adding something from the palette is a click, not a drag, on touch.
 */

export interface EditableRackProps {
  rack: LabRack;
  face: "front" | "rear";
  uPx: number;
  selectedId: string | null;
  onSelect: (deviceId: string | null) => void;
  onMove: (deviceId: string, uStart: number) => void;
  onAddAt: (uStart: number) => void;
  pending?: boolean;
}

export function EditableRack({
  rack,
  face,
  uPx,
  selectedId,
  onSelect,
  onMove,
  onAddAt,
  pending = false,
}: EditableRackProps) {
  const geo = rackGeometry(rack, uPx);
  const rows = Array.from({ length: rack.uHeight });

  const { drag, dragHandlers, announcement } = useRackDrag({
    rack,
    devices: rack.devices,
    uPx,
    face,
    onCommit: onMove,
    disabled: pending,
  });

  const visible = rack.devices.filter(
    (device) =>
      device.uStart != null &&
      device.mountStyle === "rackmount" &&
      (device.face === "both" || device.face === face),
  );

  // Whether a unit can take anything at all, asked the same way the server
  // asks it. A per-unit set of its own would drift: it would miss that a
  // rear-only PDU blocks a both-faces device, and that two half-width switches
  // can share a unit. The probe is the smallest standard device, so a unit that
  // fails it has no room for anything.
  const occupancy = React.useMemo(
    () => buildOccupancy(rack.devices),
    [rack.devices],
  );
  const isFree = (uStart: number) =>
    checkPlacement(rack, occupancy, {
      uStart,
      uHeight: 1,
      widthFraction: "full",
      face: "both",
    }).ok;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-stretch">
        {/* Unit numbers in their own gutter, doubling as add buttons. */}
        <div className="shrink-0 relative" style={{ width: Math.max(18, uPx * 0.8) }}>
          {rows.map((_, i) => {
            const label = railLabel(rack, i);
            const free = isFree(label);
            return (
              <div
                key={i}
                className="absolute right-1 flex items-center justify-end"
                style={{ top: i * uPx, height: uPx }}
              >
                {free ? (
                  <button
                    type="button"
                    onClick={() => onAddAt(label)}
                    // Without this the button announces as just its number,
                    // which says nothing about what pressing it does.
                    aria-label={`Add a device at U${label}`}
                    title={`Add a device at U${label}`}
                    className="group flex items-center gap-0.5 rounded px-0.5 text-ink-muted/60 hover:text-accent transition-colors"
                  >
                    <Icon
                      name="plus"
                      size={9}
                      className="opacity-0 group-hover:opacity-100 transition-opacity"
                    />
                    <span
                      className="font-mono select-none"
                      style={{ fontSize: Math.max(7, Math.min(10, uPx * 0.34)) }}
                    >
                      {label}
                    </span>
                  </button>
                ) : (
                  <span
                    className="font-mono text-ink-muted/40 select-none pr-0.5"
                    style={{ fontSize: Math.max(7, Math.min(10, uPx * 0.34)) }}
                  >
                    {label}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div
          className="relative rounded-md bg-surface-1 border border-hairline shadow-panel"
          style={{ width: geo.totalWidthPx }}
        >
          <div className="flex" style={{ height: geo.bodyHeightPx }}>
            <div
              className="vr-rail shrink-0"
              style={{ width: geo.railWidthPx }}
              aria-hidden="true"
            />

            <div className="relative shrink-0" style={{ width: geo.bodyWidthPx }}>
              {rows.map((_, i) => {
                const label = railLabel(rack, i);
                const free = isFree(label);
                return (
                  <button
                    key={i}
                    type="button"
                    tabIndex={-1}
                    onClick={() => free && onAddAt(label)}
                    aria-hidden="true"
                    className={cn(
                      "absolute inset-x-0 border-b border-hairline/30 transition-colors",
                      free && "hover:bg-accent/8 cursor-copy",
                    )}
                    style={{ top: i * uPx, height: uPx }}
                  />
                );
              })}

              {/* Where a dragged device would land. */}
              {drag && (
                <div
                  className={cn(
                    "absolute inset-x-0 rounded-[3px] border-2 border-dashed pointer-events-none z-30",
                    drag.valid
                      ? "border-accent bg-accent/10"
                      : "border-danger bg-danger/10",
                  )}
                  style={{
                    top: drag.topOffset * uPx,
                    height:
                      (rack.devices.find((d) => d.id === drag.deviceId)?.uHeight ??
                        1) * uPx,
                  }}
                >
                  <span
                    className={cn(
                      "absolute left-1 top-0.5 text-[9px] font-mono",
                      drag.valid ? "text-accent" : "text-danger",
                    )}
                  >
                    U{drag.uStart}
                  </span>
                </div>
              )}

              {visible.map((device) => {
                const type = deviceType(device.typeSlug);
                const isDragging = drag?.deviceId === device.id;
                const isColliding = drag?.collidesWith.includes(device.id);
                const bounds = widthBounds(asWidthFraction(device.widthFraction));
                const top = uStartToTopOffset(rack, device.uStart!, device.uHeight);
                const handlers = dragHandlers(device);

                return (
                  <button
                    key={device.id}
                    type="button"
                    data-device-id={device.id}
                    onClick={() => onSelect(device.id)}
                    onPointerDown={handlers.onPointerDown}
                    onKeyDown={handlers.onKeyDown}
                    aria-label={`${device.name}, ${type.label}, ${device.uHeight}U at U${device.uStart}. Arrow keys move it, Enter places it.`}
                    aria-pressed={selectedId === device.id}
                    className={cn(
                      "vr-chassis absolute rounded-[3px] overflow-hidden text-left touch-none",
                      "border border-chassis-edge/25 transition-shadow",
                      "hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
                      selectedId === device.id && "border-accent ring-2 ring-accent/40 z-20",
                      isColliding && "ring-2 ring-danger/60 z-20",
                      isDragging && "opacity-40",
                      pending && "pointer-events-none opacity-60",
                      "cursor-grab active:cursor-grabbing",
                    )}
                    style={{
                      top: top * uPx,
                      height: device.uHeight * uPx,
                      left: `${bounds.left}%`,
                      width: `${bounds.width}%`,
                    }}
                  >
                    <Faceplate
                      style={type.faceplate}
                      typeSlug={device.typeSlug}
                      uHeight={device.uHeight}
                      face={face}
                      compact={uPx < 16}
                    />
                    {uPx >= 18 && (
                      <span className="absolute inset-x-0 bottom-0 px-1.5 pb-0.5 pt-2 truncate text-[10px] leading-none font-medium text-ink bg-gradient-to-t from-surface-0/85 to-transparent">
                        {device.name}
                      </span>
                    )}
                    <span className="absolute right-1 top-1 opacity-0 hover:opacity-100 transition-opacity">
                      <Icon name="drag" size={10} className="text-ink-muted" />
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              className="vr-rail shrink-0"
              style={{ width: geo.railWidthPx }}
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {drag && !drag.valid && drag.message && (
        <p className="text-[11px] text-danger">{drag.message}</p>
      )}

      {/* Keyboard moves have to be spoken, or they are invisible. */}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
