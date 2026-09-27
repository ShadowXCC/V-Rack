"use client";

import * as React from "react";
import type { LabCable } from "@/lib/lab/types";
import {
  CABLE_CATEGORY_INFO,
  cableCategory,
  cableColor,
  isDashed,
  type CableCategory,
} from "@/lib/specs/cabling";
import { cn } from "@/lib/cn";

/**
 * The cable overlay.
 *
 * This is the reason the racks are DOM elements with an SVG layer on top rather
 * than one big SVG scene: a cable between two racks has to start at a port that
 * lives inside one rack's box and end at a port inside another's. The layer
 * measures where those anchors actually landed after layout and draws between
 * them, so the lines stay correct through zooming, wrapping and theme changes.
 */

export interface CableLayerProps {
  cables: LabCable[];
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** Changes whenever anything that affects where devices sit changes. */
  revision: string;
  selectedDeviceId: string | null;
  hoveredCableId: string | null;
  onHoverCable: (cableId: string | null) => void;
  visible: boolean;
  /**
   * Whether cables accept the pointer. Off by default: the overlay sits above
   * the racks, so a hit area wide enough to grab a 1px curve also covers the
   * devices underneath and swallows their clicks. Selecting a device is the
   * primary interaction and always wins; hovering individual cables is opt-in.
   */
  interactive: boolean;
  /** Clicking a cable, when cables accept the pointer. */
  onSelectCable?: (cableId: string) => void;
  selectedCableId?: string | null;
  /** Cables drawn faintly, e.g. those outside the category being worked on. */
  mutedIds?: Set<string>;
}

interface Segment {
  id: string;
  path: string;
  medium: string;
  label: string;
  related: boolean;
  /** The colour recorded for this run, when the hoster gave it one. */
  colorHex: string | null;
}

/** Power runs dash long; a Wi-Fi link, which is no run at all, dots. */
function dashFor(medium: string): string | undefined {
  if (!isDashed(medium)) return undefined;
  return cableCategory(medium) === "power" ? "4 3" : "1.5 3";
}

export function CableLayer({
  cables,
  containerRef,
  revision,
  selectedDeviceId,
  hoveredCableId,
  onHoverCable,
  visible,
  interactive,
  onSelectCable,
  selectedCableId = null,
  mutedIds,
}: CableLayerProps) {
  const [segments, setSegments] = React.useState<Segment[]>([]);
  const [size, setSize] = React.useState({ width: 0, height: 0 });

  const measure = React.useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const box = container.getBoundingClientRect();
    setSize({ width: container.scrollWidth, height: container.scrollHeight });

    const anchorFor = (portId: string, deviceId: string): DOMRect | null => {
      const port = container.querySelector<HTMLElement>(
        `[data-port-id="${CSS.escape(portId)}"]`,
      );
      if (port) return port.getBoundingClientRect();
      // On the front face ports are not drawn, so the cable terminates at the
      // device itself rather than vanishing.
      const device = container.querySelector<HTMLElement>(
        `[data-device-id="${CSS.escape(deviceId)}"]`,
      );
      return device ? device.getBoundingClientRect() : null;
    };

    const next: Segment[] = [];

    for (const cable of cables) {
      const a = anchorFor(cable.a.portId, cable.a.deviceId);
      const b = anchorFor(cable.b.portId, cable.b.deviceId);
      if (!a || !b) continue;

      const ax = a.left - box.left + a.width / 2 + container.scrollLeft;
      const ay = a.top - box.top + a.height / 2 + container.scrollTop;
      const bx = b.left - box.left + b.width / 2 + container.scrollLeft;
      const by = b.top - box.top + b.height / 2 + container.scrollTop;

      // Control points bow the line horizontally, which keeps parallel runs
      // between the same two racks from collapsing into one thick stroke.
      const dx = Math.abs(bx - ax);
      const bow = Math.min(120, Math.max(24, dx * 0.4));

      next.push({
        id: cable.id,
        path: `M ${ax} ${ay} C ${ax + bow} ${ay}, ${bx - bow} ${by}, ${bx} ${by}`,
        medium: cable.medium,
        colorHex: cable.colorHex ?? null,
        label: cable.label || `${cable.a.deviceName} → ${cable.b.deviceName}`,
        related:
          selectedDeviceId != null &&
          (cable.a.deviceId === selectedDeviceId ||
            cable.b.deviceId === selectedDeviceId),
      });
    }

    setSegments(next);
  }, [cables, containerRef, selectedDeviceId]);

  React.useLayoutEffect(() => {
    if (!visible) return;
    // One frame's delay lets the browser finish laying the racks out; measuring
    // synchronously here returns stale boxes after a zoom change.
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [measure, revision, visible]);

  React.useEffect(() => {
    if (!visible) return;
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => measure());
    observer.observe(container);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure, containerRef, visible]);

  if (!visible || segments.length === 0) return null;

  const anySelected = selectedDeviceId != null;

  return (
    <svg
      className="absolute inset-0 pointer-events-none overflow-visible"
      width={size.width}
      height={size.height}
      // Not aria-hidden while cables are interactive: each run carries a
      // <title> naming its ends, which is the only description of the cabling
      // outside the topology view.
      aria-hidden={interactive ? undefined : "true"}
      role={interactive ? "group" : undefined}
      aria-label={interactive ? "Cables between devices" : undefined}
    >
      <g>
        {segments.map((segment) => {
          const selected = selectedCableId === segment.id;
          const active = selected || segment.related || hoveredCableId === segment.id;
          const muted = !active && mutedIds?.has(segment.id);
          const color = cableColor(segment.medium, segment.colorHex);
          // Power sits a step back from data, so the network reads first.
          const recede = cableCategory(segment.medium) === "power" ? 0.75 : 1;
          return (
            <g key={segment.id}>
              {/* `label` was computed and never read, so "Inspect" thickened a
                  stroke and identified nothing. A <title> is what an SVG shape
                  has instead of a tooltip, and it reaches assistive tech too.
                  Only while inspecting: the default label names both ends, and
                  rendering it always would put every device's name into the
                  page a second time. */}
              {interactive && <title>{segment.label}</title>}
              {/* A wide transparent stroke makes hovering a 1px curve
                  practical without thickening the line — but only when cable
                  inspection is switched on, because it would otherwise cover
                  the devices below it. */}
              {interactive && (
                <path
                  d={segment.path}
                  stroke="transparent"
                  strokeWidth={10}
                  fill="none"
                  className="pointer-events-auto cursor-pointer"
                  data-cable-id={segment.id}
                  onMouseEnter={() => onHoverCable(segment.id)}
                  onMouseLeave={() => onHoverCable(null)}
                  onClick={onSelectCable ? () => onSelectCable(segment.id) : undefined}
                />
              )}
              <path
                d={segment.path}
                stroke={color}
                strokeWidth={selected ? 3 : active ? 2 : 1.25}
                fill="none"
                strokeLinecap="round"
                className="transition-[opacity,stroke-width] duration-150"
                // An attribute, not a class: a CSS opacity would override it,
                // and power runs then never dimmed with everything else.
                opacity={active ? 0.95 : (anySelected || muted ? 0.15 : 0.45) * recede}
                strokeDasharray={dashFor(segment.medium)}
              />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/**
 * The legend, which doubles as the filter: one chip per category on the
 * floor, each showing or hiding that category's cables.
 */
export function CableLegend({
  categories,
  hidden,
  onToggle,
}: {
  /** Only the categories that have cables; an empty one is not worth a chip. */
  categories: CableCategory[];
  hidden: ReadonlySet<CableCategory>;
  onToggle: (category: CableCategory) => void;
}) {
  if (categories.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Cable categories">
      {categories.map((category) => {
        const shown = !hidden.has(category);
        return (
          <button
            key={category}
            type="button"
            aria-pressed={shown}
            onClick={() => onToggle(category)}
            className={cn(
              "inline-flex items-center gap-1.5 h-7 px-2 rounded-md border text-[10px] uppercase tracking-wide transition-colors",
              shown
                ? "border-hairline bg-surface-1 text-ink-secondary hover:bg-surface-2"
                : "border-dashed border-hairline text-ink-muted/70 hover:text-ink-muted",
            )}
          >
            <span
              className={cn("h-0.5 w-4 rounded-full", !shown && "opacity-30")}
              style={{ background: `var(${CABLE_CATEGORY_INFO[category].color})` }}
            />
            {CABLE_CATEGORY_INFO[category].label}
          </button>
        );
      })}
    </div>
  );
}
