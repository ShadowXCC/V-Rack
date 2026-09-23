import type { Topology, TopologyEdge, TopologyNode, TopologyTier } from "@/lib/lab/topology";

/**
 * Where every node and edge sits, in pixels.
 *
 * Kept free of React and of the DOM because two very different renderers read
 * it: the interactive graph, and the exporter that writes a standalone SVG. If
 * the layout lived inside the component, an exported diagram could only ever be
 * a screenshot of whatever happened to be on screen.
 */

export const NODE_W = 150;
export const NODE_H = 46;
export const GAP_X = 28;
export const GAP_Y = 90;
export const PAD = 24;

/**
 * Room down the left for the tier names.
 *
 * The widest tier starts at x=0, so without a gutter its first node sits under
 * "ENDPOINTS" — which is exactly the row that is usually widest.
 */
export const LABEL_GUTTER = 62;

export const TIER_LABEL: Record<TopologyTier, string> = {
  wan: "Internet",
  gateway: "Gateway",
  core: "Core",
  access: "Access",
  endpoint: "Endpoints",
};

export interface PlacedNode {
  node: TopologyNode;
  x: number;
  y: number;
}

export interface PlacedEdge {
  edge: TopologyEdge;
  /** Centre of the node each end attaches to. */
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface PlacedTier {
  tier: TopologyTier;
  label: string;
  y: number;
}

export interface TopologyLayout {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  tiers: PlacedTier[];
  /** The drawing itself, without the surrounding padding. */
  width: number;
  height: number;
  /** What a container has to be to hold the drawing and its padding. */
  totalWidth: number;
  totalHeight: number;
  /** Where the nodes start, once the tier labels have their gutter. */
  contentX: number;
  contentY: number;
  /** Where the tier labels start. */
  labelX: number;
}

/**
 * Lays the tiers out as rows and centres each one within the widest, so the
 * graph reads as a pyramid — the way everyone sketches a network on a
 * whiteboard, and what makes the shape legible with no manual positioning.
 */
export function layoutTopology(topology: Topology): TopologyLayout {
  const tiers = topology.tiers.filter((tier) =>
    topology.nodes.some((node) => node.tier === tier),
  );

  // `computeTopology` has already assigned each node a column within its tier.
  // Ordering belongs there; this module only turns it into pixels.
  const byTier = new Map<TopologyTier, TopologyNode[]>();
  for (const tier of tiers) {
    byTier.set(
      tier,
      topology.nodes
        .filter((node) => node.tier === tier)
        .sort((a, b) => a.column - b.column),
    );
  }

  const rowWidth = (count: number) =>
    count === 0 ? 0 : count * NODE_W + (count - 1) * GAP_X;

  const width = Math.max(
    0,
    ...tiers.map((tier) => rowWidth(byTier.get(tier)!.length)),
  );

  const positions = new Map<string, { x: number; y: number }>();
  const placed: PlacedNode[] = [];

  tiers.forEach((tier, row) => {
    const inTier = byTier.get(tier)!;
    const offset = (width - rowWidth(inTier.length)) / 2;
    const y = row * (NODE_H + GAP_Y);

    inTier.forEach((node, i) => {
      const x = offset + i * (NODE_W + GAP_X);
      positions.set(node.id, { x, y });
      placed.push({ node, x, y });
    });
  });

  const edges: PlacedEdge[] = [];
  for (const edge of topology.edges) {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    if (!a || !b) continue;
    edges.push({
      edge,
      ax: a.x + NODE_W / 2,
      ay: a.y + NODE_H / 2,
      bx: b.x + NODE_W / 2,
      by: b.y + NODE_H / 2,
    });
  }

  const height = tiers.length === 0 ? 0 : tiers.length * (NODE_H + GAP_Y) - GAP_Y;

  return {
    nodes: placed,
    edges,
    tiers: tiers.map((tier, row) => ({
      tier,
      label: TIER_LABEL[tier],
      y: row * (NODE_H + GAP_Y),
    })),
    width,
    height,
    totalWidth: width + PAD * 2 + LABEL_GUTTER,
    totalHeight: height + PAD * 2,
    contentX: PAD + LABEL_GUTTER,
    contentY: PAD,
    labelX: PAD,
  };
}

/** The S-curve an edge is drawn with, in the layout's own coordinates. */
export function edgePath(edge: PlacedEdge): string {
  const mid = (edge.ay + edge.by) / 2;
  return `M ${edge.ax} ${edge.ay} C ${edge.ax} ${mid}, ${edge.bx} ${mid}, ${edge.bx} ${edge.by}`;
}

/* -------------------------------------------------------------------------- */
/* Zoom                                                                       */
/* -------------------------------------------------------------------------- */

export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2.5;
export const DEFAULT_ZOOM = 1;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}
