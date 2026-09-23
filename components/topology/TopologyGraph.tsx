"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { NODE_H, NODE_W, edgePath, type TopologyLayout } from "./layout";

/**
 * The network, drawn from the cabling rather than from a separate diagram.
 *
 * Presentation only: where things go is decided by `layoutTopology`, and what
 * is selected is decided by whoever renders this. Keeping state out means the
 * exporter can lay out the same graph without mounting a component.
 */

const MEDIUM_COLOR: Record<string, string> = {
  power: "var(--vr-cable-power)",
  dac: "var(--vr-cable-dac)",
  aoc: "var(--vr-cable-dac)",
  "fiber-om3": "var(--vr-cable-fiber)",
  "fiber-om4": "var(--vr-cable-fiber)",
  "fiber-os2": "var(--vr-cable-fiber)",
};

export interface TopologyGraphProps {
  layout: TopologyLayout;
  selectedId: string | null;
  neighbourIds: Set<string>;
  onSelect: (nodeId: string) => void;
}

export function TopologyGraph({
  layout,
  selectedId,
  neighbourIds,
  onSelect,
}: TopologyGraphProps) {
  if (layout.nodes.length === 0) return null;

  return (
    <div
      className="relative"
      style={{ width: layout.totalWidth, height: layout.totalHeight }}
    >
      <svg
        className="absolute inset-0 pointer-events-none"
        width={layout.totalWidth}
        height={layout.totalHeight}
        aria-hidden="true"
      >
        <g transform={`translate(${layout.contentX}, ${layout.contentY})`}>
          {layout.edges.map((placed) => {
            const { edge } = placed;
            const active =
              selectedId != null &&
              (edge.from === selectedId || edge.to === selectedId);

            return (
              <path
                key={edge.id}
                d={edgePath(placed)}
                fill="none"
                stroke={MEDIUM_COLOR[edge.medium] ?? "var(--vr-cable-copper)"}
                strokeWidth={active ? 2 : 1.25}
                opacity={active ? 0.95 : selectedId ? 0.12 : 0.4}
                strokeLinecap="round"
              />
            );
          })}
        </g>
      </svg>

      <div
        className="absolute"
        style={{
          left: layout.contentX,
          top: layout.contentY,
          width: layout.width,
          height: layout.height,
        }}
      >
        {layout.nodes.map(({ node, x, y }) => {
          const isSelected = selectedId === node.id;
          const isNeighbour = neighbourIds.has(node.id);

          return (
            <button
              key={node.id}
              type="button"
              data-node-id={node.id}
              onClick={() => onSelect(node.id)}
              aria-pressed={isSelected}
              className={cn(
                "absolute rounded-md border bg-surface-1 px-2.5 py-1.5 text-left transition-all",
                "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2",
                isSelected
                  ? "border-accent ring-2 ring-accent/35 z-10"
                  : "border-hairline hover:border-accent/50",
                selectedId && !isSelected && !isNeighbour && "opacity-35",
              )}
              style={{ left: x, top: y, width: NODE_W, height: NODE_H }}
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
                <span className="text-[11px] text-ink truncate">{node.label}</span>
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

      {/* Tier labels down the left edge, in their own gutter. */}
      {layout.tiers.map((tier) => (
        <span
          key={tier.tier}
          className="absolute text-[9px] uppercase tracking-wider text-ink-muted/60 select-none"
          style={{ left: layout.labelX, top: layout.contentY + tier.y + NODE_H / 2 - 6 }}
        >
          {tier.label}
        </span>
      ))}
    </div>
  );
}
