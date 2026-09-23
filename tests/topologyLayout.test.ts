import { describe, expect, it } from "vitest";
import type { Topology, TopologyNode, TopologyTier } from "@/lib/lab/topology";
import {
  GAP_X,
  GAP_Y,
  LABEL_GUTTER,
  NODE_H,
  NODE_W,
  PAD,
  layoutTopology,
} from "@/components/topology/layout";

/**
 * The layout is what both renderers agree on: the interactive graph positions
 * its buttons from it, and the exporter draws a standalone SVG from the same
 * numbers. A drift here shows up as an export that does not match the screen,
 * which is exactly the failure nobody notices until they have sent the file.
 */

function node(
  id: string,
  tier: TopologyTier,
  column: number,
): TopologyNode {
  return {
    id,
    label: id,
    sublabel: "",
    typeSlug: "switch",
    hue: 200,
    tier,
    rackId: null,
    portCount: 0,
    usedPorts: 0,
    freePorts: 0,
    column,
    row: 0,
  };
}

function topology(nodes: TopologyNode[], edges: Topology["edges"] = []): Topology {
  return {
    nodes,
    edges,
    tiers: ["wan", "gateway", "core", "access", "endpoint"],
    isolatedNodeIds: [],
  };
}

describe("network map layout", () => {
  it("draws nothing for an empty topology", () => {
    const layout = layoutTopology(topology([]));
    expect(layout.nodes).toEqual([]);
    expect(layout.width).toBe(0);
    expect(layout.height).toBe(0);
  });

  it("skips tiers with no nodes, so an empty row leaves no gap", () => {
    // Nothing is a gateway here: core must sit immediately under wan.
    const layout = layoutTopology(
      topology([node("w", "wan", 0), node("c", "core", 0)]),
    );

    expect(layout.tiers.map((t) => t.tier)).toEqual(["wan", "core"]);
    expect(layout.nodes.find((n) => n.node.id === "w")!.y).toBe(0);
    expect(layout.nodes.find((n) => n.node.id === "c")!.y).toBe(NODE_H + GAP_Y);
    expect(layout.height).toBe(2 * (NODE_H + GAP_Y) - GAP_Y);
  });

  it("spaces nodes across a tier by column", () => {
    const layout = layoutTopology(
      topology([
        node("a", "core", 0),
        node("b", "core", 1),
        node("c", "core", 2),
      ]),
    );

    const xs = layout.nodes.map((n) => n.x).sort((l, r) => l - r);
    expect(xs).toEqual([0, NODE_W + GAP_X, 2 * (NODE_W + GAP_X)]);
    expect(layout.width).toBe(3 * NODE_W + 2 * GAP_X);
  });

  it("centres a narrow tier within the widest one", () => {
    // One gateway above three endpoints: the gateway should sit over the
    // middle of the row below rather than hard left.
    const layout = layoutTopology(
      topology([
        node("g", "gateway", 0),
        node("e1", "endpoint", 0),
        node("e2", "endpoint", 1),
        node("e3", "endpoint", 2),
      ]),
    );

    const gateway = layout.nodes.find((n) => n.node.id === "g")!;
    const middle = layout.nodes.find((n) => n.node.id === "e2")!;
    expect(gateway.x).toBe(middle.x);
    expect(gateway.x + NODE_W / 2).toBe(layout.width / 2);
  });

  it("orders a tier by column rather than by array position", () => {
    const layout = layoutTopology(
      topology([node("second", "core", 1), node("first", "core", 0)]),
    );

    const first = layout.nodes.find((n) => n.node.id === "first")!;
    const second = layout.nodes.find((n) => n.node.id === "second")!;
    expect(first.x).toBeLessThan(second.x);
  });

  it("anchors edges to the centre of the nodes they join", () => {
    const layout = layoutTopology(
      topology(
        [node("a", "gateway", 0), node("b", "core", 0)],
        [
          {
            id: "cable",
            from: "a",
            to: "b",
            medium: "cat6",
            speedMbps: 1000,
            speedLabel: "1G",
            label: "a → b",
            crossesRacks: false,
          },
        ],
      ),
    );

    expect(layout.edges).toHaveLength(1);
    const edge = layout.edges[0]!;
    expect(edge.ay).toBe(NODE_H / 2);
    expect(edge.by).toBe(NODE_H + GAP_Y + NODE_H / 2);
  });

  it("drops an edge whose endpoint is not on the graph", () => {
    const layout = layoutTopology(
      topology(
        [node("a", "core", 0)],
        [
          {
            id: "dangling",
            from: "a",
            to: "missing",
            medium: "cat6",
            speedMbps: null,
            speedLabel: "—",
            label: "",
            crossesRacks: false,
          },
        ],
      ),
    );

    expect(layout.edges).toEqual([]);
  });

  it("reserves padding around the drawing", () => {
    const layout = layoutTopology(topology([node("a", "core", 0)]));
    expect(layout.totalWidth).toBe(layout.width + PAD * 2 + LABEL_GUTTER);
    expect(layout.totalHeight).toBe(layout.height + PAD * 2);
  });

  // The widest tier starts at x=0, and is usually "Endpoints" — the longest
  // label of the five. Without its own gutter it would sit under the first node.
  it("keeps the tier labels clear of the leftmost node", () => {
    const layout = layoutTopology(
      topology([node("a", "endpoint", 0), node("b", "endpoint", 1)]),
    );

    const leftmost = Math.min(...layout.nodes.map((n) => n.x));
    expect(layout.labelX).toBeLessThan(layout.contentX);
    expect(layout.contentX + leftmost - layout.labelX).toBe(LABEL_GUTTER);
  });
});
