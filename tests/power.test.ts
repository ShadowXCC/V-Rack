import { describe, expect, it } from "vitest";
import { CONTINUOUS_LOAD_FACTOR, computePower } from "@/lib/lab/power";
import { labFromContent } from "@/lib/lab/hydrate";
import { DEFAULT_PUBLIC_POLICY } from "@/lib/lab/policy";
import type { LabContent } from "@/lib/lab/labFile";
import type { LabSettings } from "@/lib/lab/types";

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
  publicPolicy: DEFAULT_PUBLIC_POLICY,
  energyCostPerKwh: 0.2,
  currency: "USD",
  setupComplete: true,
  demoSeeded: false,
};

/** A PDU with one 15A bank, feeding whatever servers are passed in. */
function labWith(serverWatts: number[]): LabContent {
  const devices: LabContent["devices"] = [
    {
      id: "pdu",
      rackId: "r1",
      typeSlug: "pdu",
      name: "PDU",
      vendor: "",
      model: "",
      mountStyle: "rackmount",
      uStart: 1,
      uHeight: 1,
      face: "rear",
      widthFraction: "full",
      sortOrder: 0,
      hostname: "",
      primaryIp: "",
      macAddress: "",
      managementUrl: "",
      serialNumber: "",
      assetTag: "",
      firmwareVersion: "",
      status: "active",
      notesMarkdown: "",
      privateNotes: "",
      isPublic: true,
      specs: {
        kind: "pdu",
        style: "basic",
        inputVoltage: 120,
        circuits: [{ label: "Bank A", ampRating: 15, outletCount: 8 }],
      },
    },
  ];

  const ports: LabContent["ports"] = [];
  const cables: LabContent["cables"] = [];

  serverWatts.forEach((watts, i) => {
    devices.push({
      id: `s${i}`,
      rackId: "r1",
      typeSlug: "server",
      name: `Server ${i}`,
      vendor: "",
      model: "",
      mountStyle: "rackmount",
      uStart: i + 2,
      uHeight: 1,
      face: "both",
      widthFraction: "full",
      sortOrder: i + 1,
      powerIdleW: watts / 2,
      powerMaxW: watts,
      hostname: "",
      primaryIp: "",
      macAddress: "",
      managementUrl: "",
      serialNumber: "",
      assetTag: "",
      firmwareVersion: "",
      status: "active",
      notesMarkdown: "",
      privateNotes: "",
      isPublic: true,
      specs: { kind: "compute" },
    });
    ports.push({
      id: `pdu-out-${i}`,
      deviceId: "pdu",
      label: `Bank A ${i + 1}`,
      kind: "c13",
      poe: "none",
      face: "rear",
      index: i,
      groupLabel: "Bank A",
      isUplink: false,
      notes: "",
    });
    ports.push({
      id: `s${i}-in`,
      deviceId: `s${i}`,
      label: "PSU 1",
      kind: "c14",
      poe: "none",
      face: "rear",
      index: 0,
      groupLabel: "Power",
      isUplink: false,
      notes: "",
    });
    cables.push({
      id: `c${i}`,
      aPortId: `pdu-out-${i}`,
      bPortId: `s${i}-in`,
      medium: "power",
      label: "",
      notes: "",
      isPublic: true,
    });
  });

  return {
    zones: [],
    racks: [
      {
        id: "r1",
        name: "Rack",
        formFactor: "19in",
        uHeight: 12,
        uNumbering: "bottom-up",
        holeType: "square",
        mountingHardware: "cagenut",
        purposeMarkdown: "",
        sortOrder: 0,
        isPublic: true,
      },
    ],
    devices,
    ports,
    cables,
    workloads: [],
    wanLinks: [],
    pages: [],
    media: [],
  };
}

describe("power budget", () => {
  it("rolls draw up through power cables into the circuit that feeds them", () => {
    const lab = labFromContent(labWith([200, 300]), settings);
    const report = computePower(lab);

    expect(report.idleW).toBe(250); // half of each
    expect(report.maxW).toBe(500);

    const circuit = report.pdus[0]!.circuits[0]!;
    expect(circuit.maxW).toBe(500);
    expect(circuit.deviceIds).toHaveLength(2);
  });

  it("derates capacity to 80% of the breaker rating", () => {
    const lab = labFromContent(labWith([100]), settings);
    const circuit = computePower(lab).pdus[0]!.circuits[0]!;
    expect(circuit.capacityW).toBeCloseTo(15 * 120 * CONTINUOUS_LOAD_FACTOR);
    expect(CONTINUOUS_LOAD_FACTOR).toBe(0.8);
  });

  it("warns before a circuit is over, not only after", () => {
    // 15A × 120V × 0.8 = 1440W derated. 1300W is 90% of that.
    const warning = computePower(labFromContent(labWith([1300]), settings));
    expect(warning.pdus[0]!.circuits[0]!.status).toBe("warning");
    expect(warning.warnings.length).toBeGreaterThan(0);

    const over = computePower(labFromContent(labWith([1600]), settings));
    expect(over.pdus[0]!.circuits[0]!.status).toBe("over");
  });

  it("stays OK comfortably under the derated limit", () => {
    const report = computePower(labFromContent(labWith([500]), settings));
    expect(report.pdus[0]!.circuits[0]!.status).toBe("ok");
    expect(report.warnings).toHaveLength(0);
  });

  it("flags a device that draws power but has no power cable", () => {
    const content = labWith([200]);
    content.cables = []; // unplug everything
    const report = computePower(labFromContent(content, settings));
    expect(report.unpoweredDeviceIds).toContain("s0");
  });

  it("converts idle draw into a monthly cost", () => {
    const report = computePower(labFromContent(labWith([200]), settings));
    // 100W idle → 0.1kW × 24 × 30.44 ≈ 73kWh at 0.20 = ~14.6
    expect(report.monthlyKwh).toBeCloseTo(73.06, 1);
    expect(report.monthlyCost).toBeCloseTo(14.61, 1);
  });

  it("bills an attached board to its host's rack, not to \"unracked\"", () => {
    // A HAT draws real watts. It has no unit and no power cable of its own,
    // so it has to arrive in the total through its host.
    const content = labWith([200]);
    content.devices.push({
      id: "hat",
      rackId: "r1",
      parentDeviceId: "s0",
      typeSlug: "expansion-board",
      name: "PoE HAT",
      vendor: "",
      model: "",
      mountStyle: "attached",
      uStart: null,
      uHeight: 0,
      face: "both",
      widthFraction: "full",
      sortOrder: 99,
      powerIdleW: 2,
      powerMaxW: 6,
      hostname: "",
      primaryIp: "",
      macAddress: "",
      managementUrl: "",
      serialNumber: "",
      assetTag: "",
      firmwareVersion: "",
      status: "active",
      notesMarkdown: "",
      privateNotes: "",
      isPublic: true,
      specs: { kind: "compute" },
    });

    const report = computePower(labFromContent(content, settings));

    // 100W idle on the server, plus the board's 2W.
    expect(report.idleW).toBe(102);
    expect(report.maxW).toBe(206);
    expect(report.perRack.r1!.idleW).toBe(102);
    expect(report.perRack.unracked).toBeUndefined();
  });

  it("does not nag about an attached board having no power cable", () => {
    // A HAT draws through the board it is bolted to. It can never have a cable
    // of its own, so flagging it would be a warning nobody could ever clear.
    const content = labWith([200]);
    content.devices.push({
      id: "hat",
      rackId: "r1",
      parentDeviceId: "s0",
      typeSlug: "expansion-board",
      name: "PoE HAT",
      vendor: "",
      model: "",
      mountStyle: "attached",
      uStart: null,
      uHeight: 0,
      face: "both",
      widthFraction: "full",
      sortOrder: 99,
      powerIdleW: 2,
      powerMaxW: 6,
      hostname: "",
      primaryIp: "",
      macAddress: "",
      managementUrl: "",
      serialNumber: "",
      assetTag: "",
      firmwareVersion: "",
      status: "active",
      notesMarkdown: "",
      privateNotes: "",
      isPublic: true,
      specs: { kind: "compute" },
    });

    const report = computePower(labFromContent(content, settings));
    expect(report.unpoweredDeviceIds).not.toContain("hat");

    // A device merely sitting on a shelf does have its own brick, so it keeps
    // being flagged until that brick is documented.
    const shelved = structuredClone(content);
    shelved.devices.find((d) => d.id === "hat")!.mountStyle = "shelf";
    const shelfReport = computePower(labFromContent(shelved, settings));
    expect(shelfReport.unpoweredDeviceIds).toContain("hat");
  });
});
