"use client";

import * as React from "react";
import { canHostChildren, deviceType, hostingOf } from "@/lib/specs/deviceTypes";
import {
  asMountWidth,
  fitsRackWidth,
  rackMountWidth,
  tooWideMessage,
} from "@/lib/specs/mountWidth";
import {
  buildOccupancy,
  describeBlockers,
  deviceBox,
  hasRoomAt,
  occupantsAt,
  railLabel,
} from "@/lib/editor/occupancy";
import type { DragState } from "@/lib/editor/useRackDrag";
import type { DragSubject } from "@/lib/editor/dragSubject";
import { subjectFromDevice } from "@/lib/editor/dragSubject";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import {
  AttachedBadge,
  ShelfContents,
  shelfLayout,
} from "@/components/floor/DeviceSlot";
import { Faceplate, faceplateCounts } from "@/components/floor/Faceplate";
import { rackGeometry } from "@/components/floor/geometry";
import { Icon } from "@/components/ui/Icon";

/**
 * The rack as an editing surface.
 *
 * Devices can be dragged between units with a pointer or moved with the arrow
 * keys; both paths run the same validation and the same commit, so neither is
 * a second-class fallback. Free units are drop targets in their own right, so
 * adding something from the palette is a click, not a drag, on touch.
 *
 * The gesture itself is owned by `RackEditor`, because a drag can start in the
 * palette and end on the rack's lid — neither of which is in here. This draws
 * the state it is handed and reports where its body is; it decides nothing
 * about placement.
 */

export interface EditableRackProps {
  rack: LabRack;
  face: "front" | "rear";
  uPx: number;
  selectedId: string | null;
  onSelect: (deviceId: string | null) => void;
  onAddAt: (uStart: number) => void;
  /** Arms the palette to mount something on this device. */
  onAddTo: (deviceId: string) => void;
  /** The gesture in progress, owned above. Null when nothing is being dragged. */
  drag: DragState | null;
  beginDrag: (subject: DragSubject, event: React.PointerEvent) => void;
  keyHandler: (device: LabDevice) => (event: React.KeyboardEvent) => void;
  /** Measured by the drag to turn a pointer position into a rack unit. */
  bodyRef: React.RefObject<HTMLDivElement | null>;
  pending?: boolean;
}

export function EditableRack({
  rack,
  face,
  uPx,
  selectedId,
  onSelect,
  onAddAt,
  onAddTo,
  drag,
  beginDrag,
  keyHandler,
  bodyRef,
  pending = false,
}: EditableRackProps) {
  const geo = rackGeometry(rack, uPx);
  const rows = Array.from({ length: rack.uHeight });

  const rackWidth = rackMountWidth(rack.formFactor);

  /** The unit the drag would land in, if it is over one at all. */
  const unitTarget = drag?.target?.kind === "unit" ? drag.target : null;
  const hostTargetId = drag?.target?.kind === "host" ? drag.target.deviceId : null;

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

            <div
              ref={bodyRef}
              className="relative shrink-0"
              style={{ width: geo.bodyWidthPx }}
            >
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
                const box = deviceBox(rack, device, uPx);
                if (!box) return null;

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
                      top: box.top,
                      height: box.height,
                      left: `${box.leftPct}%`,
                      width: `${box.widthPct}%`,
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

              {/* Where the drag would land. The height comes from what is being
                  carried rather than from a lookup in the rack, so a catalogue
                  entry that has no row yet still previews at its real size. */}
              {drag && unitTarget && (
                <div
                  className={cn(
                    "absolute inset-x-0 rounded-[3px] border-2 border-dashed pointer-events-none z-30",
                    drag.valid
                      ? "border-accent bg-accent/10"
                      : "border-danger bg-danger/10",
                  )}
                  // A loaded shelf previews with its contents, which stand
                  // above the plate on screen whichever way the rack counts.
                  style={{
                    top: (unitTarget.topOffset - drag.subject.clearance) * uPx,
                    height: (drag.subject.uHeight + drag.subject.clearance) * uPx,
                  }}
                >
                  <span
                    className={cn(
                      "absolute left-1 top-0.5 text-[9px] font-mono",
                      drag.valid ? "text-accent" : "text-danger",
                    )}
                  >
                    U{unitTarget.uStart}
                  </span>
                </div>
              )}

              {visible.map((device) => {
                const type = deviceType(device.typeSlug);
                const isDragging = drag?.subject.id === device.id;
                const isColliding = drag?.collidesWith.includes(device.id);
                // Offered as the thing that would carry what is being dragged.
                const isHostTarget = hostTargetId === device.id;
                // Bolted to rails it is too wide for. Only a lab documented
                // before widths existed can hold one, but it has to read as
                // wrong rather than draw as though it were fine.
                const tooWide = !fitsRackWidth(
                  asMountWidth(device.mountWidth),
                  rackWidth,
                );
                const box = deviceBox(rack, device, uPx);
                if (!box) return null;
                const onKeyDown = keyHandler(device);

                const hosting = hostingOf(device.typeSlug);
                // A shelf sharing its unit shrinks to the tray its contents
                // stand on, as it does in the viewer.
                const lip =
                  hosting?.render === "band" ? shelfLayout(device, uPx) : null;
                const top = lip?.shared ? box.top + lip.plateTop : box.top;
                const height = lip?.shared ? lip.plateHeight : box.height;

                return (
                  <React.Fragment key={device.id}>
                  <button
                    type="button"
                    data-device-id={device.id}
                    onClick={() => onSelect(device.id)}
                    onPointerDown={(event) =>
                      beginDrag(subjectFromDevice(device), event)
                    }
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
                      onKeyDown(event);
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
                        : lip?.shared
                          ? device.name
                          : undefined
                    }
                    className={cn(
                      "vr-chassis absolute rounded-[3px] overflow-hidden text-left touch-none z-10",
                      "border border-chassis-edge/25 transition-shadow",
                      "hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
                      selectedId === device.id && "border-accent ring-2 ring-accent/40 z-20",
                      isColliding && "ring-2 ring-danger/60 z-20",
                      // Offering to carry it reads the same way a valid unit
                      // does, and the same way a refusal does when it cannot.
                      isHostTarget &&
                        (drag?.valid
                          ? "ring-2 ring-accent bg-accent/10 z-20"
                          : "ring-2 ring-danger/60 z-20"),
                      tooWide && "ring-2 ring-warning/70 z-20",
                      isDragging && "opacity-40",
                      pending && "pointer-events-none opacity-60",
                      "cursor-grab active:cursor-grabbing",
                    )}
                    style={{
                      top,
                      height,
                      left: `${box.leftPct}%`,
                      width: `${box.widthPct}%`,
                    }}
                  >
                    <Faceplate
                      style={type.faceplate}
                      typeSlug={device.typeSlug}
                      uHeight={device.uHeight}
                      face={face}
                      compact={uPx < 16}
                      {...faceplateCounts(device)}
                    />
                    {uPx >= 18 && !lip?.shared && (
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

      {drag && drag.target && !drag.valid && drag.message && (
        <p className="text-[11px] text-danger">{drag.message}</p>
      )}
    </div>
  );
}
