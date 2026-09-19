"use client";

import * as React from "react";
import { deviceType } from "@/lib/specs/deviceTypes";
import type { WidthFraction } from "@/lib/specs/deviceTypes";
import { uStartToTopOffset, widthBounds } from "@/lib/editor/occupancy";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Faceplate } from "./Faceplate";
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
  dimmed?: boolean;
  highlighted?: boolean;
  onSelect: (deviceId: string) => void;
  onFocusDevice?: (deviceId: string) => void;
  tabIndex?: number;
}

export function DeviceSlot({
  device,
  rack,
  face,
  uPx,
  selected,
  dimmed,
  highlighted,
  onSelect,
  onFocusDevice,
  tabIndex,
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
  const shelfChildren = device.children;

  return (
    <>
      <button
        type="button"
        data-device-id={device.id}
        data-selected={selected || undefined}
        tabIndex={tabIndex}
        onClick={() => onSelect(device.id)}
        onFocus={() => onFocusDevice?.(device.id)}
        aria-label={`${device.name} — ${type.label}, ${device.uHeight}U at U${device.uStart}`}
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
          top: topOffset * uPx,
          height,
          left: `${bounds.left}%`,
          width: `${bounds.width}%`,
        }}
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
              height < 20 && "hidden",
            )}
          >
            {device.name}
          </span>
        )}

        {device.status !== "active" && !compact && (
          <span
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-ink-muted"
            title={device.status}
          />
        )}

        {/* Rear-face port anchors. The cable layer looks these up by id to find
            where a line should actually terminate. */}
        {face === "rear" && !compact && (
          <PortAnchors device={device} />
        )}
      </button>

      {/* Things sitting on a shelf. They claim no rack units of their own, so
          they are drawn on the shelf's surface, extending up into the space
          above it exactly as they would in the room. */}
      {shelfChildren.length > 0 && (
        <ShelfContents
          shelf={device}
          rack={rack}
          uPx={uPx}
          face={face}
          selectedId={selected ? device.id : null}
          onSelect={onSelect}
        />
      )}
    </>
  );
}

function PortAnchors({ device }: { device: LabDevice }) {
  const rearPorts = device.ports.filter((p) => p.face === "rear").slice(0, 32);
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

function ShelfContents({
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
  // Occupy the unit above the shelf without claiming it in the occupancy map.
  const bandHeight = uPx * 0.92;

  return (
    <div
      className="absolute flex items-end gap-1 px-1 pointer-events-none"
      style={{
        top: shelfTop * uPx - bandHeight,
        height: bandHeight,
        left: `${bounds.left}%`,
        width: `${bounds.width}%`,
      }}
    >
      {shelf.children.map((child) => {
        const type = deviceType(child.typeSlug);
        return (
          <button
            key={child.id}
            type="button"
            data-device-id={child.id}
            onClick={() => onSelect(child.id)}
            aria-label={`${child.name} — ${type.label}, on ${shelf.name}`}
            className={cn(
              "vr-chassis pointer-events-auto relative flex-1 min-w-0 rounded-[2px] overflow-hidden",
              "border border-dashed border-chassis-edge/30 transition-colors",
              "hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent",
              selectedId === child.id && "border-accent ring-2 ring-accent/40",
            )}
            style={{ height: "82%" }}
            title={`${child.name} (on ${shelf.name})`}
          >
            <Faceplate
              style={type.faceplate}
              typeSlug={child.typeSlug}
              uHeight={1}
              face={face}
              compact={uPx < 20}
            />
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

/** Pulls the counts the faceplate needs out of whichever spec kind applies. */
function faceplateCounts(device: LabDevice): {
  portCount: number;
  bayCount: number;
  outletCount: number;
} {
  const specs = device.specs;
  let portCount = device.ports.filter((p) => !isPowerKind(p.kind)).length;
  let bayCount = 0;
  let outletCount = 0;

  if (specs.kind === "network") {
    const declared = (specs.ports ?? []).reduce((s, g) => s + g.count, 0);
    if (declared > 0) portCount = declared;
  } else if (specs.kind === "compute") {
    bayCount = (specs.storage ?? []).reduce((s, e) => s + (e.count ?? 0), 0);
  } else if (specs.kind === "disk-shelf") {
    bayCount = specs.bayCount ?? 0;
  } else if (specs.kind === "pdu") {
    outletCount =
      (specs.circuits ?? []).reduce((s, c) => s + c.outletCount, 0) || 8;
  } else if (specs.kind === "patch-panel") {
    portCount = specs.portCount ?? 24;
  }

  return { portCount, bayCount, outletCount };
}

function isPowerKind(kind: string): boolean {
  return kind.startsWith("c1") || kind.startsWith("c2") || kind.startsWith("nema");
}
