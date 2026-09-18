"use client";

import * as React from "react";
import type { Topology } from "@/lib/lab/topology";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";

/**
 * The network, drawn from the cabling rather than from a separate diagram.
 *
 * Nodes are laid out in tiers — internet, gateway, core, access, endpoints —
 * because that is how everyone sketches a network on a whiteboard, and it makes
 * the shape of the lab legible without any manual positioning.
 */

const NODE_W = 150;
const NODE_H = 46;
const GAP_X = 28;
const GAP_Y = 90;
const PAD = 24;

const TIER_LABEL: Record<string, string> = {
  wan: "Internet",
  gateway: "Gateway",
  core: "Core",
  access: "Access",
  endpoint: "Endpoints",
};

const MEDIUM_COLOR: Record<string, string> = {
  power: "var(--vr-cable-power)",
  dac: "var(--vr-cable-dac)",
  aoc: "var(--vr-cable-dac)",
  "fiber-om3": "var(--vr-cable-fiber)",
  "fiber-om4": "var(--vr-cable-fiber)",
  "fiber-os2": "var(--vr-cable-fiber)",
};

export function TopologyGraph({ topology }: { topology: Topology }) {
  const [selected, setSelected] = React.useState<string | null>(null);

  const tiers = topology.tiers.filter((tier) =>
    topology.nodes.some((node) => node.tier === tier),
  );

  const positions = new Map<string, { x: number; y: number }>();
  let width = 0;

  tiers.forEach((tier, row) => {
    const inTier = topology.nodes.filter((node) => node.tier === tier);
    const rowWidth = inTier.length * NODE_W + (inTier.length - 1) * GAP_X;
    width = Math.max(width, rowWidth);
    inTier.forEach((node, i) => {
      positions.set(node.id, {
        x: i * (NODE_W + GAP_X) + (rowWidth < 0 ? 0 : 0),
        y: row * (NODE_H + GAP_Y),
      });
    });
  });

  // Centre each tier within the widest one so the graph reads as a pyramid.
  tiers.forEach((tier) => {
    const inTier = topology.nodes.filter((node) => node.tier === tier);
    const rowWidth = inTier.length * NODE_W + (inTier.length - 1) * GAP_X;
    const offset = (width - rowWidth) / 2;
    for (const node of inTier) {
      const pos = positions.get(node.id)!;
      pos.x += offset;
    }
  });

  const height = tiers.length * (NODE_H + GAP_Y) - GAP_Y;
  const neighbours = React.useMemo(() => {
    if (!selected) return new Set<string>();
    const ids = new Set<string>();
    for (const edge of topology.edges) {
      if (edge.from === selected) ids.add(edge.to);
      if (edge.to === selected) ids.add(edge.from);
    }
    return ids;
  }, [selected, topology.edges]);

  if (topology.nodes.length === 0) return null;

  return (
    <div className="overflow-x-auto rounded-lg border border-hairline bg-surface-0 p-4">
      <div
        className="relative mx-auto"
        style={{ width: width + PAD * 2, height: height + PAD * 2 }}
      >
        <svg
          className="absolute inset-0 pointer-events-none"
          width={width + PAD * 2}
          height={height + PAD * 2}
          aria-hidden="true"
        >
          <g transform={`translate(${PAD}, ${PAD})`}>
            {topology.edges.map((edge) => {
              const a = positions.get(edge.from);
              const b = positions.get(edge.to);
              if (!a || !b) return null;

              const ax = a.x + NODE_W / 2;
              const ay = a.y + NODE_H / 2;
              const bx = b.x + NODE_W / 2;
              const by = b.y + NODE_H / 2;
              const mid = (ay + by) / 2;

              const active =
                selected != null &&
                (edge.from === selected || edge.to === selected);

              return (
                <path
                  key={edge.id}
                  d={`M ${ax} ${ay} C ${ax} ${mid}, ${bx} ${mid}, ${bx} ${by}`}
                  fill="none"
                  stroke={MEDIUM_COLOR[edge.medium] ?? "var(--vr-cable-copper)"}
                  strokeWidth={active ? 2 : 1.25}
                  opacity={active ? 0.95 : selected ? 0.12 : 0.4}
                  strokeLinecap="round"
                />
              );
            })}
          </g>
        </svg>

        <div
          className="absolute"
          style={{ left: PAD, top: PAD, width, height }}
        >
          {topology.nodes.map((node) => {
            const pos = positions.get(node.id);
            if (!pos) return null;
            const isSelected = selected === node.id;
            const isNeighbour = neighbours.has(node.id);

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelected(isSelected ? null : node.id)}
                aria-pressed={isSelected}
                className={cn(
                  "absolute rounded-md border bg-surface-1 px-2.5 py-1.5 text-left transition-all",
                  "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2",
                  isSelected
                    ? "border-accent ring-2 ring-accent/35 z-10"
                    : "border-hairline hover:border-accent/50",
                  selected && !isSelected && !isNeighbour && "opacity-35",
                )}
                style={{ left: pos.x, top: pos.y, width: NODE_W, height: NODE_H }}
              >
                <span className="flex items-center gap-1.5">
                  <Icon
                    name={
                      node.typeSlug === "wan"
                        ? "cloud"
                        : iconForDeviceType(node.typeSlug)
                    }
                    size={12}
                    className="text-ink-muted shrink-0"
                  />
                  <span className="text-[11px] text-ink truncate">
                    {node.label}
                  </span>
                </span>
                <span className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="text-[9px] text-ink-muted truncate">
                    {node.sublabel}
                  </span>
                  {node.portCount > 0 && (
                    <span
                      className={cn(
                        "text-[9px] font-mono shrink-0",
                        node.freePorts === 0 ? "text-warning" : "text-ink-muted",
                      )}
                      title={`${node.freePorts} of ${node.portCount} ports free`}
                    >
                      {node.freePorts}/{node.portCount}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Tier labels down the left edge. */}
        {tiers.map((tier, row) => (
          <span
            key={tier}
            className="absolute -left-1 text-[9px] uppercase tracking-wider text-ink-muted/60 select-none"
            style={{ top: PAD + row * (NODE_H + GAP_Y) + NODE_H / 2 - 6 }}
          >
            {TIER_LABEL[tier]}
          </span>
        ))}
      </div>
    </div>
  );
}
