"use client";

import * as React from "react";
import type { FloorBlock } from "@/lib/lab/floor";
import type { Lab } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { LooseDeviceGroup, RackView } from "./RackView";
import { clampZoom } from "./geometry";

/**
 * The floor itself: every rack and location side by side, with drag to pan
 * and ctrl-wheel to zoom.
 *
 * Shared by the public floor and the cabling editor, which differ in what a
 * click on a device means and what is drawn over the top — so those arrive as
 * callbacks and children, and everything about where things stand is here.
 */

export interface FloorStageProps {
  lab: Lab;
  /** From `floorBlocks`, in the order the hoster arranged them. */
  blocks: FloorBlock[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  contentRef: React.RefObject<HTMLDivElement | null>;
  face: "front" | "rear";
  uPx: number;
  onZoom: (update: (current: number) => number) => void;
  selectedId: string | null;
  highlightedIds: Set<string>;
  dimOthers: boolean;
  onSelectDevice: (id: string) => void;
  onSelectRack: (id: string) => void;
  /** The device under the pointer, or null once it leaves them all. */
  onHoverDevice?: (id: string | null) => void;
  /** Centre the racks in the viewport rather than starting them at the left. */
  centred: boolean;
  className?: string;
  /** Drawn in the floor's own coordinates: the cable layer, mostly. */
  children?: React.ReactNode;
}

export function FloorStage({
  lab,
  blocks,
  scrollRef,
  contentRef,
  face,
  uPx,
  onZoom,
  selectedId,
  highlightedIds,
  dimOthers,
  onSelectDevice,
  onSelectRack,
  onHoverDevice,
  centred,
  className,
  children,
}: FloorStageProps) {
  const [dragging, setDragging] = React.useState(false);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    function onWheel(event: WheelEvent) {
      // Only hijack the wheel when a modifier is held; plain scrolling should
      // still scroll the page, which is what people expect on a long floor.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      onZoom((current) => clampZoom(current - Math.sign(event.deltaY) * 2));
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [scrollRef, onZoom]);

  const drag = React.useRef<{ x: number; scrollLeft: number } | null>(null);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    // Dragging the background pans; dragging anything clickable must not, or
    // the pointer capture below takes its click. Cables are SVG paths and the
    // rack-top band is a div, so neither is a button.
    if ((event.target as Element).closest("button, a, [role=button], [data-cable-id]")) return;
    const el = scrollRef.current;
    if (!el) return;
    drag.current = { x: event.clientX, scrollLeft: el.scrollLeft };
    setDragging(true);
    el.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!drag.current || !el) return;
    el.scrollLeft = drag.current.scrollLeft - (event.clientX - drag.current.x);
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    drag.current = null;
    setDragging(false);
    scrollRef.current?.releasePointerCapture(event.pointerId);
  }

  return (
    <div
      ref={scrollRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={cn(
        "relative flex-1 min-w-0 overflow-x-auto overflow-y-auto rounded-lg",
        "bg-surface-0 border border-hairline",
        dragging ? "cursor-grabbing" : "cursor-grab",
        className,
      )}
      style={{ ["--vr-u-px" as string]: `${uPx}px` }}
    >
      <div
        ref={contentRef}
        // One listener for every device rather than a prop threaded through
        // each rack; the innermost device wins, so a shelf's child is itself.
        onPointerOver={onHoverDevice ? (event) => onHoverDevice(deviceAt(event.target)) : undefined}
        onPointerLeave={onHoverDevice ? () => onHoverDevice(null) : undefined}
        className={cn(
          "relative flex items-start gap-8 p-6 min-h-full w-max",
          centred && "mx-auto justify-center",
        )}
        style={{ minWidth: "100%" }}
      >
        {/* One sequence, so the loose group stands where it was put rather
            than always after everything else. A rack's top is drawn on the
            rack it belongs to, so it is handed over rather than laid out as
            a container of its own — `floorBlocks` leaves it out. */}
        {blocks.map((block) =>
          block.kind === "loose" ? (
            <LooseDeviceGroup
              key={block.id}
              devices={block.devices}
              face={face}
              uPx={uPx}
              selectedId={selectedId}
              dimOthers={dimOthers}
              highlightedIds={highlightedIds}
              onSelectDevice={onSelectDevice}
            />
          ) : (
            <RackView
              key={block.id}
              rack={block.rack}
              topLocation={
                lab.racks.find((r) => r.sitsOnRackId === block.rack.id) ?? null
              }
              face={face}
              uPx={uPx}
              selectedId={selectedId}
              highlightedIds={highlightedIds}
              dimOthers={dimOthers}
              onSelectDevice={onSelectDevice}
              onSelectRack={onSelectRack}
            />
          ),
        )}

        {children}

        {lab.racks.length === 0 && lab.looseDevices.length === 0 && (
          <div className="flex-1 flex items-center justify-center py-20">
            <p className="text-sm text-ink-muted">No racks have been set up yet.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function deviceAt(target: EventTarget): string | null {
  return (target as Element).closest("[data-device-id]")?.getAttribute("data-device-id") ?? null;
}

/** The zoom at which the whole floor fits the viewport's width. */
export function fitZoom(
  scroll: HTMLDivElement | null,
  content: HTMLDivElement | null,
  current: number,
): number {
  if (!scroll || !content) return current;
  const ratio = scroll.clientWidth / Math.max(1, content.scrollWidth);
  return clampZoom(Math.floor(current * ratio * 0.95));
}
