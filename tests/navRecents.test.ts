import { describe, expect, it } from "vitest";
import { buildNavRecents } from "@/lib/admin/navRecents";
import { labContentSchema } from "@/lib/lab/labFile";
import { labFromContent } from "@/lib/lab/hydrate";
import { LOOSE_LAST } from "@/lib/lab/floor";
import { DEFAULT_PUBLIC_POLICY } from "@/lib/lab/policy";
import { flattenDevices, isRunnable } from "@/lib/lab/types";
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
  it("lists the cabling pages, counting what each one holds", () => {
    const lab = labOf({
      racks: [{ id: "r1", name: "Rack" }],
      devices: [
        { id: "sw", rackId: "r1", typeSlug: "switch", name: "Switch" },
        { id: "srv", rackId: "r1", typeSlug: "server", name: "Server" },
        { id: "pdu", rackId: "r1", typeSlug: "pdu", name: "PDU" },
      ],
      ports: [
        { id: "p1", deviceId: "sw", label: "1", kind: "rj45" },
        { id: "p2", deviceId: "srv", label: "1", kind: "rj45" },
        { id: "p3", deviceId: "pdu", label: "1", kind: "c13" },
        { id: "p4", deviceId: "srv", label: "PSU", kind: "c14" },
      ],
      cables: [
        { id: "c1", aPortId: "p1", bPortId: "p2", medium: "cat6" },
        { id: "c2", aPortId: "p3", bPortId: "p4", medium: "power" },
      ],
    });

    const cabling = buildNavRecents(lab).cabling;
    expect(cabling.map((i) => i.href)).toEqual([
      "/admin/cabling",
      "/admin/cabling/network",
      "/admin/cabling/power",
      "/admin/cabling/display",
      "/admin/cabling/other",
    ]);
    expect(cabling.map((i) => i.hint)).toEqual(["", "1 cable", "1 cable", "", ""]);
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
    expect(recents.software.length).toBeGreaterThan(0);

    for (const item of recents.software) {
      expect(item.href).toBe(`/admin/software?device=${item.id}`);
      expect(isRunnable(deviceIn(lab, item.id))).toBe(true);
    }
  });
});
