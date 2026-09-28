import { describe, expect, it } from "vitest";
import { buildDemoLab } from "@/lib/demo/demoLab";
import { labContentSchema } from "@/lib/lab/labFile";
import {
  cardPortId,
  planCardPorts,
  type ExistingPort,
} from "@/lib/lab/cardPorts";
import type { PcieCard } from "@/lib/specs/common";
import type { DeviceSpecs } from "@/lib/specs/schemas";

const X520: PcieCard = {
  id: "c1",
  name: "Intel X520-DA2",
  kind: "nic",
  portKind: "sfp+",
  portCount: 2,
  portSpeedMbps: 10_000,
};

function specs(...pcie: PcieCard[]): DeviceSpecs {
  return { kind: "compute", pcie };
}

/** The rows a plan's creations would leave behind, as the next save sees them. */
function rows(plan: ReturnType<typeof planCardPorts>): ExistingPort[] {
  return plan.create.map((port) => ({
    id: port.id,
    label: port.label,
    kind: port.kind,
    speedMbps: port.speedMbps,
    index: port.index,
  }));
}

describe("ports that follow a network card", () => {
  it("makes one rear port per jack on a new card", () => {
    const plan = planCardPorts({ deviceId: "d1", before: null, after: specs(X520), existing: [] });

    expect(plan.create.map((p) => [p.id, p.label, p.kind, p.speedMbps, p.face])).toEqual([
      ["d1-nic-c1-0", "Intel X520-DA2 1", "sfp+", 10_000, "rear"],
      ["d1-nic-c1-1", "Intel X520-DA2 2", "sfp+", 10_000, "rear"],
    ]);
    expect(plan.create.every((p) => p.groupLabel === "Intel X520-DA2")).toBe(true);
    expect(plan.update).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  it("numbers new ports after the ones the device already has", () => {
    const existing: ExistingPort[] = [
      { id: "onboard", label: "GbE 1", kind: "rj45", speedMbps: 1000, index: 3 },
    ];
    const plan = planCardPorts({ deviceId: "d1", before: null, after: specs(X520), existing });
    expect(plan.create.map((p) => p.index)).toEqual([4, 5]);
  });

  it("names an unnamed card by its place among the NICs", () => {
    const gpu: PcieCard = { name: "RX 7800 XT", kind: "gpu" };
    const bare: PcieCard = { ...X520, id: "c2", name: undefined, portCount: 1 };
    const plan = planCardPorts({
      deviceId: "d1",
      before: null,
      after: specs(gpu, X520, bare),
      existing: [],
    });
    expect(plan.create.find((p) => p.id === "d1-nic-c2-0")?.label).toBe("NIC 2");
  });

  it("ignores a NIC with no ports recorded, or no id to tie them to", () => {
    const plan = planCardPorts({
      deviceId: "d1",
      before: null,
      after: specs({ ...X520, portCount: undefined }, { ...X520, id: undefined }),
      existing: [],
    });
    expect(plan.create).toEqual([]);
  });

  it("does nothing for a card that has not changed", () => {
    const first = planCardPorts({ deviceId: "d1", before: null, after: specs(X520), existing: [] });
    const plan = planCardPorts({
      deviceId: "d1",
      before: specs(X520),
      after: specs({ ...X520, generation: "3" }),
      existing: rows(first),
    });
    expect(plan).toEqual({ create: [], update: [], remove: [] });
  });

  it("drops the surplus when the count goes down", () => {
    const first = planCardPorts({ deviceId: "d1", before: null, after: specs(X520), existing: [] });
    const plan = planCardPorts({
      deviceId: "d1",
      before: specs(X520),
      after: specs({ ...X520, portCount: 1 }),
      existing: rows(first),
    });
    expect(plan.remove).toEqual([{ id: "d1-nic-c1-1", label: "Intel X520-DA2 2" }]);
    expect(plan.create).toEqual([]);
  });

  it("changes the kind and speed of the ports it keeps", () => {
    const first = planCardPorts({ deviceId: "d1", before: null, after: specs(X520), existing: [] });
    const plan = planCardPorts({
      deviceId: "d1",
      before: specs(X520),
      after: specs({ ...X520, portKind: "sfp28", portSpeedMbps: 25_000 }),
      existing: rows(first),
    });
    expect(plan.update.map((u) => [u.id, u.kind, u.speedMbps, u.rename])).toEqual([
      ["d1-nic-c1-0", "sfp28", 25_000, undefined],
      ["d1-nic-c1-1", "sfp28", 25_000, undefined],
    ]);
  });

  it("follows a renamed card, except where a port was renamed by hand", () => {
    const existing = rows(
      planCardPorts({ deviceId: "d1", before: null, after: specs(X520), existing: [] }),
    );
    existing[0]!.label = "WAN";

    const plan = planCardPorts({
      deviceId: "d1",
      before: specs(X520),
      after: specs({ ...X520, name: "X520" }),
      existing,
    });
    expect(plan.update).toEqual([
      {
        id: "d1-nic-c1-1",
        label: "Intel X520-DA2 2",
        kind: "sfp+",
        speedMbps: 10_000,
        rename: { label: "X520 2", groupLabel: "X520" },
      },
    ]);
  });

  it("removes every port of a card that is gone or no longer a NIC", () => {
    const existing = rows(
      planCardPorts({ deviceId: "d1", before: null, after: specs(X520), existing: [] }),
    );
    const expected = [
      { id: cardPortId("d1", "c1", 0), label: "Intel X520-DA2 1" },
      { id: cardPortId("d1", "c1", 1), label: "Intel X520-DA2 2" },
    ];

    for (const after of [
      specs(),
      specs({ ...X520, kind: "hba" }),
      { kind: "network", ports: [] } satisfies DeviceSpecs,
    ]) {
      expect(planCardPorts({ deviceId: "d1", before: specs(X520), after, existing }).remove).toEqual(
        expected,
      );
    }
  });

  it("never touches another card's ports, or ports the device had anyway", () => {
    const other: PcieCard = { ...X520, id: "c10", name: "Other" };
    const existing: ExistingPort[] = [
      ...rows(planCardPorts({ deviceId: "d1", before: null, after: specs(X520, other), existing: [] })),
      { id: "onboard", label: "GbE 1", kind: "rj45", speedMbps: 1000, index: 0 },
    ];
    const plan = planCardPorts({
      deviceId: "d1",
      before: specs(X520, other),
      after: specs(other),
      existing,
    });
    expect(plan.remove.map((p) => p.id)).toEqual(["d1-nic-c1-0", "d1-nic-c1-1"]);
  });
});

describe("the demo lab's network card", () => {
  it("seeds the X520 with its two SFP+ ports, as saving the card would", () => {
    const lab = labContentSchema.parse(buildDemoLab().lab);
    const workstation = lab.devices.find((d) => d.id === "d-workstation")!;
    const x520 = workstation.specs.kind === "compute"
      ? workstation.specs.pcie?.find((card) => card.kind === "nic")
      : undefined;
    const seeded = lab.ports.filter((p) => p.deviceId === "d-workstation");

    expect(seeded.filter((p) => p.id.startsWith("d-workstation-nic-")).map((p) => [
      p.id,
      p.label,
      p.kind,
      p.speedMbps,
    ])).toEqual([
      [cardPortId("d-workstation", x520!.id!, 0), "Intel X520-DA2 1", "sfp+", 10_000],
      [cardPortId("d-workstation", x520!.id!, 1), "Intel X520-DA2 2", "sfp+", 10_000],
    ]);
    // The onboard LAN port and the Wi-Fi card are still there, and every port
    // has an id and a place of its own.
    expect(seeded.map((p) => p.label)).toEqual(
      expect.arrayContaining(["LAN", "Wi-Fi"]),
    );
    expect(new Set(seeded.map((p) => p.id)).size).toBe(seeded.length);
    expect(new Set(seeded.map((p) => p.index)).size).toBe(seeded.length);

    // Editing nothing about the card afterwards leaves its ports alone.
    const plan = planCardPorts({
      deviceId: "d-workstation",
      before: workstation.specs,
      after: workstation.specs,
      existing: seeded.map((p) => ({ ...p, speedMbps: p.speedMbps ?? null })),
    });
    expect(plan).toEqual({ create: [], update: [], remove: [] });
  });
});
