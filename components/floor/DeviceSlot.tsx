"use client";

import * as React from "react";
import { asWidthFraction, deviceType, hostingOf } from "@/lib/specs/deviceTypes";
import type { WidthFraction } from "@/lib/specs/deviceTypes";
import { shelfBand, uStartToTopOffset, widthBounds } from "@/lib/editor/occupancy";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { hasJack } from "@/lib/specs/cabling";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/Icon";
import { Faceplate, faceplateCounts } from "./Faceplate";
import { isCompact } from "./geometry";

/**
 * One device drawn in a rack.
 *
 * It is a real <button>, not a div with a click handler: that gives keyboard
 * focus, Enter and Space activation, and a name in the accessibility tree for
 * free, which matters because the rack is the primary navigation of the whole
 * site.
 */

export interface DeviceSlotProps {
  device: LabDevice;
  rack: LabRack;
  face: "front" | "rear";
  uPx: number;
  selected: boolean;
  /** The whole selection, so a child on the shelf can be highlighted too. */
  selectedId?: string | null;
  dimmed?: boolean;
  highlighted?: boolean;
  onSelect: (deviceId: string) => void;
}

export function DeviceSlot({
  device,
  rack,
  face,
  uPx,
  selected,
  selectedId,
  dimmed,
  highlighted,
  onSelect,
}: DeviceSlotProps) {
  const type = deviceType(device.typeSlug);
  const compact = isCompact(uPx);

  if (device.uStart == null) return null;

  const topOffset = uStartToTopOffset(rack, device.uStart, device.uHeight);
  const bounds = widthBounds(device.widthFraction as WidthFraction);
  const height = device.uHeight * uPx;

  // Mounted on the other side of the rack. Drawn as a dimmed outline rather
  // than dropped, so a unit that holds a rear-only PDU does not read as empty
  // from the front — the space really is taken.
  if (device.face !== "both" && device.face !== face) {
    return (
      <div
        // Not `data-device-id`: this is a shadow of a device, and anything
        // looking for the real thing must not match it.
        data-ghost-id={device.id}
        aria-hidden="true"
        className={cn(
          // z-0 keeps it under the real device when a front-mounted and a
          // rear-mounted device share the unit.
          "absolute rounded-[3px] overflow-hidden pointer-events-none z-0",
          "border border-dashed border-ink-muted/30 bg-ink-muted/[0.06]",
          dimmed && "opacity-35",
        )}
        style={{
          top: topOffset * uPx,
          height,
          left: `${bounds.left}%`,
          width: `${bounds.width}%`,
        }}
      >
        {!compact && height >= 20 && (
          <span className="absolute inset-x-0 bottom-0 px-1.5 pb-0.5 truncate text-[10px] leading-none text-ink-muted/70">
            {device.name} · {device.face}
          </span>
        )}
      </div>
    );
  }

  const counts = faceplateCounts(device);
  // A shelf holds things on its surface, so they are drawn above it. A board
  // carries things on its own footprint, so they cannot be — they get a badge.
  const hosting = hostingOf(device.typeSlug);
  // A shelf sharing its unit shrinks to the tray its contents stand on.
  const lip = hosting?.render === "band" ? shelfLayout(device, uPx) : null;
  const box = lip?.shared
    ? { top: topOffset * uPx + lip.plateTop, height: lip.plateHeight }
    : { top: topOffset * uPx, height };

  return (
    <>
      <button
        type="button"
        data-device-id={device.id}
        data-selected={selected || undefined}
        onClick={() => onSelect(device.id)}
        aria-label={`${device.name} — ${type.label}, ${device.uHeight}U at U${device.uStart}${attachedSuffix(device)}`}
        aria-pressed={selected}
        className={cn(
          "vr-chassis absolute rounded-[3px] overflow-hidden text-left group z-10",
          "border border-chassis-edge/25 transition-[box-shadow,opacity,transform] duration-150",
          "hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
          selected && "border-accent ring-2 ring-accent/40 z-20",
          highlighted && !selected && "border-accent/60 ring-1 ring-accent/25",
          dimmed && "opacity-35",
        )}
        style={{
          ...box,
          left: `${bounds.left}%`,
          width: `${bounds.width}%`,
        }}
        title={lip?.shared ? device.name : undefined}
      >
        <Faceplate
          style={type.faceplate}
          typeSlug={device.typeSlug}
          uHeight={device.uHeight}
          face={face}
          compact={compact}
          {...counts}
        />

        {/* The label sits above the faceplate art with its own scrim so it
            stays readable over vents, ports and drive bays alike. */}
        {!compact && (
          <span
            className={cn(
              "absolute inset-x-0 bottom-0 px-1.5 pb-0.5 pt-2 truncate",
              "text-[10px] leading-none font-medium text-ink",
              "bg-gradient-to-t from-surface-0/85 to-transparent",
              box.height < 20 && "hidden",
            )}
          >
            {device.name}
          </span>
        )}

        {device.status !== "active" && !compact && !lip?.shared && (
          <span
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-ink-muted"
            title={device.status}
          />
        )}

        {hosting?.render === "badge" && (
          <AttachedBadge device={device} compact={compact} />
        )}

        {/* Rear-face port anchors. The cable layer looks these up by id to find
            where a line should actually terminate. */}
        {face === "rear" && !compact && (
          <PortAnchors device={device} />
        )}
      </button>

      {/* Things sitting on a shelf. They claim no rack units of their own, so
          they are drawn standing on the shelf, extending up from it exactly
          as they would in the room. */}
      {hosting?.render === "band" && device.children.length > 0 && (
        <ShelfContents
          shelf={device}
          rack={rack}
          uPx={uPx}
          face={face}
          selectedId={selectedId ?? (selected ? device.id : null)}
          onSelect={onSelect}
        />
      )}
    </>
  );
}

/**
 * How many boards are bolted onto this device.
 *
 * A `<span>`, never a `<button>`: the chassis it sits on is already a button,
 * and nesting interactive elements is invalid HTML. Selecting an attached board
 * happens through the detail panel, which lists them as real buttons. It is
 * aria-hidden because the host's own label already carries the count.
 */
export function AttachedBadge({
  device,
  compact,
}: {
  device: LabDevice;
  compact?: boolean;
}) {
  const count = device.children.length;
  if (count === 0 || compact) return null;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute left-1 top-1 inline-flex items-center gap-[2px] rounded-sm",
        "bg-surface-0/80 px-1 h-3 leading-none text-ink-secondary",
      )}
    >
      <Icon name="layers" size={9} />
      <span className="text-[8px] font-mono tabular-nums">{count}</span>
    </span>
  );
}

/** " · 2 attached", for a host's accessible name. Empty when it carries none. */
function attachedSuffix(device: LabDevice): string {
  const count = device.children.length;
  if (count === 0) return "";
  return `, ${count} attached: ${device.children.map((c) => c.name).join(", ")}`;
}

function PortAnchors({ device }: { device: LabDevice }) {
  // A radio or a tunnel has no jack to draw, so its link meets the device
  // itself.
  const rearPorts = device.ports
    .filter((p) => p.face === "rear" && hasJack(p.kind))
    .slice(0, 32);
  if (rearPorts.length === 0) return null;

  return (
    <span
      className="absolute inset-x-1.5 bottom-1 flex gap-[2px] justify-start pointer-events-none"
      aria-hidden="true"
    >
      {rearPorts.map((port) => (
        <span
          key={port.id}
          data-port-id={port.id}
          className="h-[3px] flex-1 max-w-2 rounded-full bg-chassis-edge/30"
        />
      ))}
    </span>
  );
}

/**
 * How a shelf and what stands on it are laid out, in pixels.
 *
 * A shelf that shares its unit is drawn as a thin tray along the bottom of its
 * plate, with its contents standing on that tray and filling the rest. One
 * that takes a unit to itself is drawn whole, with its contents in the band
 * above. Both views ask here so the shelf and its contents cannot disagree.
 */
export function shelfLayout(shelf: LabDevice, uPx: number) {
  const plate = Math.max(1, shelf.uHeight);
  const { band, shared } = shelfBand(
    shelf,
    shelf.children.map((c) => c.uHeight),
  );
  // An empty shelf is drawn whole either way: there is nothing to stand in it.
  const lip = shared && shelf.children.length > 0 ? Math.max(3, Math.round(uPx * 0.2)) : 0;
  return {
    shared: lip > 0,
    lip,
    /** Where the shelf's own button goes, relative to its plate's top edge. */
    plateTop: lip ? plate * uPx - lip : 0,
    plateHeight: lip || plate * uPx,
    /** Where the contents stand, relative to the plate's top edge. */
    bandBottom: lip ? plate * uPx - lip : 0,
    bandHeight: band * uPx - lip,
  };
}

export function ShelfContents({
  shelf,
  rack,
  uPx,
  face,
  selectedId,
  onSelect,
}: {
  shelf: LabDevice;
  rack: LabRack;
  uPx: number;
  face: "front" | "rear";
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (shelf.uStart == null) return null;

  const shelfTop = uStartToTopOffset(rack, shelf.uStart, shelf.uHeight);
  const bounds = widthBounds(shelf.widthFraction as WidthFraction);
  // As tall as the tallest thing standing on it, from the same `shelfBand`
  // the occupancy map reserves with — so what is drawn here and what refuses
  // a device up there are the same number.
  const layout = shelfLayout(shelf, uPx);

  return (
    <div
      className="absolute flex items-end gap-1 px-1 pointer-events-none"
      style={{
        // Up from the shelf's floor on screen in either numbering, because the
        // offset comes from `uStartToTopOffset` rather than the unit numbers.
        top: shelfTop * uPx + layout.bandBottom - layout.bandHeight,
        height: layout.bandHeight,
        left: `${bounds.left}%`,
        width: `${bounds.width}%`,
      }}
    >
      {shelf.children.map((child) => {
        const type = deviceType(child.typeSlug);
        const relation = hostingOf(shelf.typeSlug)?.relation ?? "on";
        const childU = Math.max(1, child.uHeight);
        return (
          <button
            key={child.id}
            type="button"
            data-device-id={child.id}
            onClick={() => onSelect(child.id)}
            aria-label={`${child.name} — ${type.label}, ${childU}U ${relation} ${shelf.name}${attachedSuffix(child)}`}
            className={cn(
              "vr-chassis pointer-events-auto relative shrink min-w-0 rounded-[2px] overflow-hidden",
              "border border-dashed border-chassis-edge/30 transition-colors",
              "hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent",
              selectedId === child.id && "border-accent ring-2 ring-accent/40",
            )}
            // Each to its own height, standing on the shelf rather than filling
            // the band: a 1U Pi beside a 3U monitor should read as one. Each to
            // its own width too, shrinking together when the shelf is full.
            style={{
              height: childU * uPx - 2 - layout.lip,
              width: `${widthBounds(asWidthFraction(child.widthFraction)).width}%`,
            }}
            title={`${child.name} (${relation} ${shelf.name})`}
          >
            <Faceplate
              style={type.faceplate}
              typeSlug={child.typeSlug}
              uHeight={childU}
              face={face}
              compact={uPx < 20}
              {...faceplateCounts(child)}
            />
            {/* A Pi on a shelf can itself be carrying HATs. Without this the
                whole second level would be invisible. */}
            <AttachedBadge device={child} compact={uPx < 22} />
            {uPx >= 22 && (
              <span className="absolute inset-0 flex items-center justify-center px-1 text-[9px] leading-none text-ink truncate">
                {child.name}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

