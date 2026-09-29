import { deviceType, isCloudType } from "@/lib/specs/deviceTypes";
import { cableCategory, portCategory } from "@/lib/specs/cabling";
import { formatSpeed, isNetworkPortKind } from "@/lib/specs/common";
import type { Lab, LabDevice } from "./types";
import { flattenDevices } from "./types";

/**
 * The network graph, derived entirely from recorded cables.
 *
 * There is no separate diagram to maintain: document which port goes where in
 * the config tool and the topology view follows. Layout is assigned by tier so
 * the picture matches how people actually draw networks — WAN at the top, then
 * gateway, core, access, and endpoints below.
 */

export type TopologyTier = "wan" | "gateway" | "core" | "access" | "endpoint";

export interface TopologyNode {
  id: string;
  label: string;
  sublabel: string;
  typeSlug: string;
  hue: number;
  tier: TopologyTier;
  rackId: string | null;
  portCount: number;
  usedPorts: number;
  freePorts: number;
  /** Assigned during layout. */
  column: number;
  row: number;
}

export interface TopologyEdge {
  id: string;
  from: string;
  to: string;
  medium: string;
  speedMbps: number | null;
  speedLabel: string;
  label: string;
  /** True when the two ends live in different racks. */
  crossesRacks: boolean;
}

export interface Topology {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  tiers: TopologyTier[];
  /** Devices with ports that are not cabled to anything at all. */
  isolatedNodeIds: string[];
}

const TIER_FOR_TYPE: Record<string, TopologyTier> = {
  firewall: "gateway",
  router: "gateway",
  switch: "core",
  "network-other": "access",
  "patch-panel": "access",
  "access-point": "endpoint",
};

export function computeTopology(lab: Lab): Topology {
  const devices = flattenDevices(lab).filter((d) => onTheNetwork(d));
  const deviceIds = new Set(devices.map((d) => d.id));

  const dataCables = lab.cables.filter(
    (c) =>
      // Network links only: an HDMI or USB run joins two devices without
      // putting either on the network. A tunnel is filed under Other, having
      // no cable, but it is a network link all the same.
      (cableCategory(c.medium) === "network" || c.medium === "tunnel") &&
      deviceIds.has(c.a.deviceId) &&
      deviceIds.has(c.b.deviceId) &&
      c.a.deviceId !== c.b.deviceId,
  );

  const connectedPorts = new Set<string>();
  for (const cable of dataCables) {
    connectedPorts.add(cable.a.portId);
    connectedPorts.add(cable.b.portId);
  }

  const degree = new Map<string, number>();
  for (const cable of dataCables) {
    degree.set(cable.a.deviceId, (degree.get(cable.a.deviceId) ?? 0) + 1);
    degree.set(cable.b.deviceId, (degree.get(cable.b.deviceId) ?? 0) + 1);
  }

  const nodes: TopologyNode[] = devices.map((device) => {
    const netPorts = device.ports.filter((p) => isNetworkPortKind(p.kind));
    const used = netPorts.filter((p) => connectedPorts.has(p.id)).length;
    const type = deviceType(device.typeSlug);

    return {
      id: device.id,
      label: device.name,
      sublabel: [device.vendor, device.model].filter(Boolean).join(" ") || type.label,
      typeSlug: device.typeSlug,
      hue: type.hue,
      tier: tierFor(device, degree.get(device.id) ?? 0),
      rackId: device.rackId,
      portCount: netPorts.length,
      usedPorts: used,
      freePorts: netPorts.length - used,
      column: 0,
      row: 0,
    };
  });

  /* WAN links become their own nodes so the picture starts at the internet
     rather than at whatever happens to be the first switch. */
  for (const link of lab.wanLinks) {
    nodes.push({
      id: `wan:${link.id}`,
      label: link.name,
      sublabel:
        link.downMbps || link.upMbps
          ? `${formatSpeed(link.downMbps)} / ${formatSpeed(link.upMbps)}`
          : link.provider,
      typeSlug: "wan",
      hue: 145,
      tier: "wan",
      rackId: null,
      portCount: 1,
      usedPorts: link.handoffPortId ? 1 : 0,
      freePorts: 0,
      column: 0,
      row: 0,
    });
  }

  const edges: TopologyEdge[] = dataCables.map((cable) => ({
    id: cable.id,
    from: cable.a.deviceId,
    to: cable.b.deviceId,
    medium: cable.medium,
    speedMbps: cable.negotiatedSpeedMbps ?? null,
    speedLabel: formatSpeed(cable.negotiatedSpeedMbps),
    label:
      cable.label ||
      `${cable.a.portLabel} → ${cable.b.portLabel}`,
    crossesRacks:
      cable.a.rackId !== cable.b.rackId &&
      cable.a.rackId !== null &&
      cable.b.rackId !== null,
  }));

  const portToDevice = new Map<string, string>();
  for (const device of devices) {
    for (const port of device.ports) portToDevice.set(port.id, device.id);
  }

  for (const link of lab.wanLinks) {
    if (!link.handoffPortId) continue;
    const target = portToDevice.get(link.handoffPortId);
    if (!target) continue;
    edges.push({
      id: `wan-edge:${link.id}`,
      from: `wan:${link.id}`,
      to: target,
      medium: link.medium,
      speedMbps: link.downMbps ?? null,
      speedLabel: formatSpeed(link.downMbps),
      label: link.name,
      crossesRacks: false,
    });
  }

  layout(nodes);

  const connectedDeviceIds = new Set(edges.flatMap((e) => [e.from, e.to]));

  return {
    nodes,
    edges,
    tiers: ["wan", "gateway", "core", "access", "endpoint"],
    isolatedNodeIds: nodes
      .filter((n) => !connectedDeviceIds.has(n.id))
      .map((n) => n.id),
  };
}

function tierFor(device: LabDevice, degree: number): TopologyTier {
  // Beyond the internet connection, so drawn on the same row as it.
  if (isCloudType(device.typeSlug)) return "wan";
  const mapped = TIER_FOR_TYPE[device.typeSlug];
  if (mapped) {
    // A switch that only has one link is an edge switch, not the core.
    if (mapped === "core" && degree <= 2) return "access";
    return mapped;
  }
  return "endpoint";
}

/**
 * On the network at all — a laptop with only a Wi-Fi radio still is, and so is
 * a cloud service reached by nothing but a tunnel.
 */
function onTheNetwork(device: LabDevice): boolean {
  return device.ports.some(
    (p) => portCategory(p.kind) === "network" || p.kind === "tunnel",
  );
}



/** Assigns a row per tier and spreads nodes evenly across each row. */
function layout(nodes: TopologyNode[]): void {
  const order: TopologyTier[] = ["wan", "gateway", "core", "access", "endpoint"];
  for (const [row, tier] of order.entries()) {
    const inTier = nodes.filter((n) => n.tier === tier);
    inTier.forEach((node, i) => {
      node.row = row;
      node.column = i;
    });
  }
}
