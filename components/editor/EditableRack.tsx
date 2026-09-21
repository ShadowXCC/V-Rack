"use client";

import * as React from "react";
import { canHostChildren, deviceType, hostingOf } from "@/lib/specs/deviceTypes";
import { asWidthFraction } from "@/lib/specs/deviceTypes";
import {
  asMountWidth,
  fitsRackWidth,
  rackMountWidth,
  tooWideMessage,
} from "@/lib/specs/mountWidth";
import {
  buildOccupancy,
  describeBlockers,
  hasRoomAt,
  occupantsAt,
  railLabel,
  uStartToTopOffset,
  widthBounds,
} from "@/lib/editor/occupancy";
import { useRackDrag } from "@/lib/editor/useRackDrag";
import type { LabRack } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { AttachedBadge, ShelfContents } from "@/components/floor/DeviceSlot";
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
  /** Arms the palette to mount something on this device. */
  onAddTo: (deviceId: string) => void;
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
  onAddTo,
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

  const rackWidth = rackMountWidth(rack.formFactor);

  const mounted = rack.devices.filter(
    (device) => device.uStart != null && device.mountStyle === "rackmount",
  );

  const visible = mounted.filter(
    (device) => device.face === "both" || device.face === face,
  );

  // Devices mounted on the face you are not looking at. Drawn dimmed rather
  // than dropped, because a unit that holds a rear-only PDU still refuses a
  // full-depth server, and "something is already there" is unanswerable when
  // the something is invisible.
  const ghosts = mounted.filter(
    (device) => device.face !== "both" && device.face !== face,
  );

  // Whether a unit can take anything at all. Asked of the occupancy map rather
  // than by probing a full-width, both-faces device: a unit holding only a
  // rear-only PDU, or only a half-width switch, has room left and has to keep
  // offering itself. What actually fits there is decided per device, once a
  // catalogue entry has been picked.
  const occupancy = React.useMemo(
    () => buildOccupancy(rack, rack.devices),
    [rack],
  );
  const isFree = (uStart: number) => hasRoomAt(occupancy, uStart);

  /** Why a full unit is refusing, named, for the tooltip on its number. */
  const blockedBy = (uStart: number) =>
    describeBlockers(occupantsAt(occupancy, uStart), rack.devices);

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
                    // A unit can have room left and still hold something on
                    // the other face; the tooltip says so, while the label
                    // stays stable.
                    title={
                      blockedBy(label)
                        ? `Add a device at U${label} — ${blockedBy(label)}.`
                        : `Add a device at U${label}`
                    }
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
                  // A full unit says what filled it, or the number just sits
                  // there inert and the refusal has no explanation anywhere.
                  <span
                    title={
                      blockedBy(label)
                        ? `U${label} — ${blockedBy(label)}.`
                        : `U${label} is full.`
                    }
                    className="font-mono text-ink-muted/40 select-none pr-0.5 cursor-help"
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

              {/* What is mounted on the face you are not looking at. Drawn
                  under everything and click-through, so the unit underneath is
                  still a drop target for the side that is free. */}
              {ghosts.map((device) => {
                const bounds = widthBounds(asWidthFraction(device.widthFraction));
                const top = uStartToTopOffset(rack, device.uStart!, device.uHeight);

                return (
                  <div
                    key={device.id}
                    // Deliberately not `data-device-id`: this is a shadow of a
                    // device, and locators that mean "the real thing" must not
                    // match it.
                    data-ghost-id={device.id}
                    aria-hidden="true"
                    className={cn(
                      // z-0 keeps it under the real device when a front- and a
                      // rear-mounted device share the unit.
                      "absolute rounded-[3px] overflow-hidden pointer-events-none z-0",
                      "border border-dashed border-ink-muted/30 bg-ink-muted/[0.06]",
                    )}
                    style={{
                      top: top * uPx,
                      height: device.uHeight * uPx,
                      left: `${bounds.left}%`,
                      width: `${bounds.width}%`,
                    }}
                  >
                    {uPx >= 18 && (
                      <span className="absolute inset-x-0 bottom-0 px-1.5 pb-0.5 truncate text-[10px] leading-none text-ink-muted/70">
                        {device.name} · {device.face}
                      </span>
                    )}
                  </div>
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
                // Bolted to rails it is too wide for. Only a lab documented
                // before widths existed can hold one, but it has to read as
                // wrong rather than draw as though it were fine.
                const tooWide = !fitsRackWidth(
                  asMountWidth(device.mountWidth),
                  rackWidth,
                );
                const bounds = widthBounds(asWidthFraction(device.widthFraction));
                const top = uStartToTopOffset(rack, device.uStart!, device.uHeight);
                const handlers = dragHandlers(device);

                const hosting = hostingOf(device.typeSlug);

                return (
                  <React.Fragment key={device.id}>
                  <button
                    type="button"
                    data-device-id={device.id}
                    onClick={() => onSelect(device.id)}
                    onPointerDown={handlers.onPointerDown}
                    onKeyDown={(event) => {
                      // Taken before the drag handler, which owns the rest of
                      // the key surface and early-returns for anything it does
                      // not move.
                      if (
                        event.key === "a" &&
                        !event.metaKey &&
                        !event.ctrlKey &&
                        canHostChildren(device.typeSlug)
                      ) {
                        event.preventDefault();
                        onSelect(device.id);
                        onAddTo(device.id);
                        return;
                      }
                      handlers.onKeyDown(event);
                    }}
                    aria-label={
                      `${device.name}, ${type.label}, ${device.uHeight}U at U${device.uStart}. ` +
                      (tooWide ? `Too wide for this rack. ` : "") +
                      `Arrow keys move it, Enter places it.` +
                      (canHostChildren(device.typeSlug)
                        ? ` A mounts something on it.`
                        : "") +
                      (device.children.length > 0
                        ? ` Carrying ${device.children.length}: ${device.children
                            .map((c) => c.name)
                            .join(", ")}.`
                        : "")
                    }
                    aria-pressed={selectedId === device.id}
                    title={
                      tooWide
                        ? tooWideMessage(
                            asMountWidth(device.mountWidth),
                            rack.formFactor,
                          )
                        : undefined
                    }
                    className={cn(
                      "vr-chassis absolute rounded-[3px] overflow-hidden text-left touch-none z-10",
                      "border border-chassis-edge/25 transition-shadow",
                      "hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
                      selectedId === device.id && "border-accent ring-2 ring-accent/40 z-20",
                      isColliding && "ring-2 ring-danger/60 z-20",
                      tooWide && "ring-2 ring-warning/70 z-20",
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
                    {/* Only for a host whose contents cannot be drawn on
                        it. A shelf's are, in the band above, so a count
                        badge there would say the same thing twice. */}
                    {hosting?.render === "badge" && (
                      <AttachedBadge device={device} compact={uPx < 16} />
                    )}
                    <span className="absolute right-1 top-1 opacity-0 hover:opacity-100 transition-opacity">
                      <Icon name="drag" size={10} className="text-ink-muted" />
                    </span>
                  </button>

                  {/* What is standing on the shelf. Drawn here too, not just
                      in the viewer: the editor is where someone finds out
                      that the shelf is why a unit will not take anything. */}
                  {hosting?.render === "band" && device.children.length > 0 && (
                    <ShelfContents
                      shelf={device}
                      rack={rack}
                      uPx={uPx}
                      face={face}
                      selectedId={selectedId}
                      onSelect={onSelect}
                    />
                  )}
                  </React.Fragment>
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
