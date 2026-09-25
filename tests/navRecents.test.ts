import { describe, expect, it } from "vitest";
import { buildNavRecents } from "@/lib/admin/navRecents";
import { labContentSchema } from "@/lib/lab/labFile";
import { labFromContent } from "@/lib/lab/hydrate";
import { LOOSE_LAST } from "@/lib/lab/floor";
import { DEFAULT_PUBLIC_POLICY } from "@/lib/lab/policy";
import { flattenDevices, isRunnable, isWirable } from "@/lib/lab/types";
import type { Lab, LabSettings } from "@/lib/lab/types";

const settings: LabSettings = {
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
  energyCostPerKwh: 0.2,
  currency: "USD",
  looseSortOrder: LOOSE_LAST,
  setupComplete: true,
  demoSeeded: false,
};

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

interface Fixture {
  racks?: { id: string; name: string }[];
  devices?: {
    id: string;
    rackId: string | null;
    typeSlug: string;
    name: string;
  }[];
  ports?: { id: string; deviceId: string; label: string; kind: string }[];
  cables?: { id: string; aPortId: string; bPortId: string; medium: string }[];
  workloads?: {
    id: string;
    deviceId: string;
    parentWorkloadId?: string;
    kind: string;
    name: string;
  }[];
}

/**
 * Hydration stamps one timestamp across every row, which is exactly the case
 * the tie-break exists for. Tests that care about ordering set the dates they
 * need afterwards.
 *
 * Only the fields the recency rule reads are worth spelling out per fixture;
 * the schema's defaults cover the rest, and `specs` gets a generic shape since
 * nothing here depends on it.
 */
function labOf(fixture: Fixture): Lab {
  const content = labContentSchema.parse({
    ...fixture,
    devices: (fixture.devices ?? []).map((d) => ({
      ...d,
      specs: { kind: "generic" },
    })),
  });
  return labFromContent(content, settings);
}

function deviceIn(lab: Lab, id: string) {
  const found = flattenDevices(lab).find((d) => d.id === id);
  if (!found) throw new Error(`no device ${id} in fixture`);
  return found;
}

describe("buildNavRecents", () => {
  it("counts a new port as working on the device, not just the device row", () => {
    const lab = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [
        { id: "old", rackId: "r1", typeSlug: "switch", name: "Old switch" },
        { id: "fresh", rackId: "r1", typeSlug: "switch", name: "Fresh switch" },
      ],
      ports: [{ id: "p1", deviceId: "fresh", label: "1", kind: "rj45" }],
    });

    // The device row says it is the stale one; the port says otherwise.
    deviceIn(lab, "old").updatedAt = ago(30);
    deviceIn(lab, "fresh").updatedAt = ago(365);
    deviceIn(lab, "fresh").ports[0]!.createdAt = ago(1);

    expect(buildNavRecents(lab).network.map((i) => i.id)).toEqual([
      "fresh",
      "old",
    ]);
  });

  it("lifts both devices a cable is plugged into", () => {
    const lab = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [
        { id: "a", rackId: "r1", typeSlug: "switch", name: "A" },
        { id: "b", rackId: "r1", typeSlug: "server", name: "B" },
        { id: "c", rackId: "r1", typeSlug: "switch", name: "C" },
      ],
      ports: [
        { id: "pa", deviceId: "a", label: "1", kind: "rj45" },
        { id: "pb", deviceId: "b", label: "1", kind: "rj45" },
        { id: "pc", deviceId: "c", label: "1", kind: "rj45" },
      ],
      cables: [{ id: "c1", aPortId: "pa", bPortId: "pb", medium: "cat6" }],
    });

    for (const id of ["a", "b", "c"]) {
      deviceIn(lab, id).updatedAt = ago(100);
      deviceIn(lab, id).ports[0]!.createdAt = ago(100);
    }
    lab.cables[0]!.createdAt = ago(1);

    const ids = buildNavRecents(lab).network.map((i) => i.id);
    expect(ids.slice(0, 2).sort()).toEqual(["a", "b"]);
    expect(ids[2]).toBe("c");
  });

  it("keeps devices with nothing to wire out of the network list", () => {
    const lab = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [
        { id: "blank", rackId: "r1", typeSlug: "blank-panel", name: "Blank" },
        { id: "sw", rackId: "r1", typeSlug: "switch", name: "Switch" },
      ],
    });

    expect(buildNavRecents(lab).network.map((i) => i.id)).toEqual(["sw"]);
  });

  it("keeps a portless type that already has ports on it", () => {
    const lab = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [
        { id: "blank", rackId: "r1", typeSlug: "blank-panel", name: "Blank" },
      ],
      ports: [{ id: "p1", deviceId: "blank", label: "1", kind: "rj45" }],
    });

    // Hiding it would strand a port the cable layer still draws.
    expect(buildNavRecents(lab).network.map((i) => i.id)).toEqual(["blank"]);
  });

  it("reads a nested workload's timestamp, not just the top-level ones", () => {
    const lab = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [
        { id: "host", rackId: "r1", typeSlug: "server", name: "Host" },
        { id: "other", rackId: "r1", typeSlug: "server", name: "Other" },
      ],
      workloads: [
        { id: "hv", deviceId: "host", kind: "hypervisor", name: "Proxmox" },
        { id: "vm", deviceId: "host", parentWorkloadId: "hv", kind: "vm", name: "VM" },
        {
          id: "svc",
          deviceId: "host",
          parentWorkloadId: "vm",
          kind: "service",
          name: "Service",
        },
      ],
    });

    deviceIn(lab, "host").updatedAt = ago(400);
    deviceIn(lab, "other").updatedAt = ago(10);
    const hv = deviceIn(lab, "host").workloads[0]!;
    hv.updatedAt = ago(400);
    hv.children[0]!.updatedAt = ago(400);
    // Only the grandchild is recent.
    hv.children[0]!.children[0]!.updatedAt = ago(1);

    expect(buildNavRecents(lab).software.map((i) => i.id)).toEqual([
      "host",
      "other",
    ]);
  });

  it("caps each section at six and breaks ties by name", () => {
    const lab = labOf({
      racks: Array.from({ length: 9 }, (_, i) => ({
        id: `r${i}`,
        // Deliberately out of alphabetical order, all sharing one timestamp.
        name: `Rack ${"IHGFEDCBA"[i]}`,
      })),
    });

    const racks = buildNavRecents(lab).racks;
    expect(racks).toHaveLength(6);
    expect(racks.map((r) => r.label)).toEqual([
      "Rack A",
      "Rack B",
      "Rack C",
      "Rack D",
      "Rack E",
      "Rack F",
    ]);
  });

  it("offers the loose bucket only when something is in it", () => {
    const empty = labOf({ racks: [{ id: "r1", name: "Rack" }] });
    expect(empty.looseDevices).toHaveLength(0);
    expect(buildNavRecents(empty).racks.map((r) => r.id)).toEqual(["r1"]);

    const loose = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [{ id: "tower", rackId: null, typeSlug: "tower-pc", name: "Tower" }],
    });
    const row = buildNavRecents(loose).racks.find((r) => r.id === "loose");
    expect(row?.href).toBe("/admin/racks/loose");
    expect(row?.hint).toBe("1 device");
  });

  it("only links to devices the destination page will actually select", () => {
    // The contract that makes a dead link impossible: every href the sidebar
    // offers has to survive the filter the page applies on arrival.
    const lab = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [
        { id: "sw", rackId: "r1", typeSlug: "switch", name: "Switch" },
        { id: "srv", rackId: "r1", typeSlug: "server", name: "Server" },
        { id: "blank", rackId: "r1", typeSlug: "blank-panel", name: "Blank" },
        { id: "shelf", rackId: "r1", typeSlug: "shelf", name: "Shelf" },
        { id: "pdu", rackId: "r1", typeSlug: "pdu", name: "PDU" },
      ],
    });

    const recents = buildNavRecents(lab);
    expect(recents.network.length).toBeGreaterThan(0);
    expect(recents.software.length).toBeGreaterThan(0);

    for (const item of recents.network) {
      expect(item.href).toBe(`/admin/network?device=${item.id}`);
      expect(isWirable(deviceIn(lab, item.id))).toBe(true);
    }
    for (const item of recents.software) {
      expect(item.href).toBe(`/admin/software?device=${item.id}`);
      expect(isRunnable(deviceIn(lab, item.id))).toBe(true);
    }
  });
});
