import { describe, expect, it } from "vitest";
import { buildDemoLab } from "@/lib/demo/demoLab";
import { LOOSE_LAST } from "@/lib/lab/floor";
import { labFromContent } from "@/lib/lab/hydrate";
import { labContentSchema } from "@/lib/lab/labFile";
import { DEFAULT_PUBLIC_POLICY } from "@/lib/lab/policy";
import { computeTopology } from "@/lib/lab/topology";

const lab = labFromContent(labContentSchema.parse(buildDemoLab().lab), {
  siteTitle: "Test",
  ownerName: "",
  tagline: "",
  projectUrl: "",
  ownerUrl: "",
  defaultTheme: "dark",
  kioskEnabled: false,
  kioskDwellMs: 6000,
  kioskIdleMs: 60000,
  topologyExportEnabled: true,
  publicPolicy: DEFAULT_PUBLIC_POLICY,
  energyCostPerKwh: 0.15,
  currency: "USD",
  looseSortOrder: LOOSE_LAST,
  setupComplete: true,
  demoSeeded: false,
});

describe("tunnels on the network graph", () => {
  const topology = computeTopology(lab);

  // Filed under Other because nothing is plugged in, but a network link all
  // the same — without this the cloud would never appear on the diagram.
  it("draws a tunnel as a link", () => {
    const tunnel = topology.edges.find((e) => e.medium === "tunnel");
    expect(tunnel).toBeDefined();
    expect([tunnel!.from, tunnel!.to].sort()).toEqual(["d-gateway", "d-vps"]);
  });

  it("puts a cloud service up beside the internet", () => {
    const vps = topology.nodes.find((n) => n.id === "d-vps");
    expect(vps?.tier).toBe("wan");
  });

  it("leaves out a cloud service nothing reaches", () => {
    expect(topology.nodes.some((n) => n.id === "d-vps-backup")).toBe(false);
  });
});
