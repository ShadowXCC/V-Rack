import { describe, expect, it } from "vitest";
import { CONTINUOUS_LOAD_FACTOR, computePower } from "@/lib/lab/power";
import { labFromContent } from "@/lib/lab/hydrate";
import { LOOSE_LAST } from "@/lib/lab/floor";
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
  topologyExportEnabled: true,
  publicPolicy: DEFAULT_PUBLIC_POLICY,
  energyCostPerKwh: 0.2,
  currency: "USD",
  looseSortOrder: LOOSE_LAST,
  setupComplete: true,
  demoSeeded: false,
};

/**
 * A bare device row, for the fixtures that need a host to hang things off.
 *
 * A HAT bolts to a board, not to a rack server — and which mount style a host
 * implies is now the host's business, so naming a host that cannot carry
 * anything no longer produces an attached device at all.
 */
function board(
  id: string,
  typeSlug: string,
  over: Partial<LabContent["devices"][number]> = {},
): LabContent["devices"][number] {
  return {
    id,
    rackId: "r1",
    typeSlug,
    name: id,
    vendor: "",
    model: "",
    mountStyle: "rackmount",
    uStart: null,
    uHeight: 1,
    face: "both",
    widthFraction: "full",
    mountWidth: null,
    sortOrder: 50,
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
    ...over,
  };
}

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
      mountWidth: null,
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
      mountWidth: null,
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
        vendor: "",
        model: "",
        formFactor: "19in",
        sitsOnRackId: null,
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

  it("does not bill the UPS feeding a PDU's inlet as one of its loads", () => {
    // A strip plugged into a UPS: the cord lands on the strip's own plug, after
    // its outlets, so it is the strip's supply rather than anything it feeds.
    const content = labWith([200]);
    content.devices.push(board("ups", "ups", { uStart: 10, powerIdleW: 20, powerMaxW: 30 }));
    content.ports.push(
      {
        id: "ups-out",
        deviceId: "ups",
        label: "Outlet 1",
        kind: "nema-5-15",
        poe: "none",
        face: "rear",
        index: 0,
        groupLabel: "Battery backup",
        isUplink: false,
        notes: "",
      },
      {
        id: "pdu-in",
        deviceId: "pdu",
        label: "Input",
        kind: "nema-5-15p",
        poe: "none",
        face: "rear",
        index: 8,
        groupLabel: "Input",
        isUplink: false,
        notes: "",
      },
    );
    content.cables.push({
      id: "c-feed",
      aPortId: "ups-out",
      bPortId: "pdu-in",
      medium: "power",
      label: "",
      notes: "",
      isPublic: true,
    });

    const pdu = computePower(labFromContent(content, settings)).pdus[0]!;
    expect(pdu.unassignedDeviceIds).toHaveLength(0);
    expect(pdu.circuits[0]!.deviceIds).toEqual(["s0"]);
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
    content.devices.push(board("pi", "sbc", { uStart: 9 }));
    content.devices.push({
      id: "hat",
      rackId: "r1",
      parentDeviceId: "pi",
      typeSlug: "expansion-board",
      name: "PoE HAT",
      vendor: "",
      model: "",
      mountStyle: "attached",
      uStart: null,
      uHeight: 0,
      face: "both",
      widthFraction: "full",
      mountWidth: null,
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
    content.devices.push(board("pi", "sbc", { uStart: 9 }));
    content.devices.push({
      id: "hat",
      rackId: "r1",
      parentDeviceId: "pi",
      typeSlug: "expansion-board",
      name: "PoE HAT",
      vendor: "",
      model: "",
      mountStyle: "attached",
      uStart: null,
      uHeight: 0,
      face: "both",
      widthFraction: "full",
      mountWidth: null,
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
    // being flagged until that brick is documented. Expressed by moving it
    // onto a shelf rather than by rewriting its mount style: which style a
    // host implies is the host's business, so a board can only ever carry
    // something "attached" and the style alone is not a thing a fixture can
    // set. That is the rule this test now leans on.
    const shelved = structuredClone(content);
    shelved.devices.push({
      ...shelved.devices.find((d) => d.id === "s0")!,
      id: "shelf",
      typeSlug: "shelf",
      name: "Shelf",
      parentDeviceId: null,
      uStart: 9,
      uHeight: 1,
      powerIdleW: null,
      powerMaxW: null,
    });
    shelved.devices.find((d) => d.id === "hat")!.parentDeviceId = "shelf";

    const shelfReport = computePower(labFromContent(shelved, settings));
    expect(shelfReport.unpoweredDeviceIds).toContain("hat");
  });

  it("ignores a stray figure on something that draws no power", () => {
    // Left behind by an old edit or an import: a shelf and a cloud service
    // with wattage recorded, and no power cable to either.
    const content = labWith([200]);
    content.devices.push(board("shelf", "shelf", { uStart: 9, powerIdleW: 40, powerMaxW: 80 }));
    content.devices.push(
      board("vps", "cloud-service", { rackId: null, powerIdleW: 10, powerMaxW: 20 }),
    );

    const report = computePower(labFromContent(content, settings));
    expect(report.idleW).toBe(100);
    expect(report.maxW).toBe(200);
    expect(report.unpoweredDeviceIds).not.toContain("shelf");
    expect(report.unpoweredDeviceIds).not.toContain("vps");
    expect(report.unknownDrawDeviceIds).not.toContain("shelf");
    expect(report.unknownDrawDeviceIds).not.toContain("vps");
  });
});

/**
 * PoE budgets.
 *
 * `poeBudgetW` has been editable and displayed from the start, and
 * `POE_PORT_WATTS` had no readers at all — so a switch could promise more PoE
 * than it can supply and nothing would notice.
 */
describe("PoE budgets", () => {
  /** A switch with `count` ports at one PoE standard, against a budget. */
  function poeSwitch(
    poe: "none" | "passive" | "af" | "at" | "bt",
    count: number,
    poeBudgetW: number | undefined,
  ) {
    const content: LabContent = {
      zones: [],
      racks: [
        {
          id: "r1",
          name: "Rack",
          vendor: "",
          model: "",
          formFactor: "19in",
          sitsOnRackId: null,
          uHeight: 12,
          uNumbering: "bottom-up",
          holeType: "square",
          mountingHardware: "cagenut",
          purposeMarkdown: "",
          sortOrder: 0,
          isPublic: true,
        },
      ],
      devices: [
        board("sw", "switch", {
          uStart: 1,
          specs: { kind: "network", poeBudgetW },
        }),
      ],
      ports: Array.from({ length: count }, (_, i) => ({
        id: `p${i}`,
        deviceId: "sw",
        label: `GbE ${i + 1}`,
        kind: "rj45",
        speedMbps: 1000,
        poe,
        face: "front" as const,
        index: i,
        groupLabel: "",
        isUplink: false,
        notes: "",
      })),
      cables: [],
      workloads: [],
      wanLinks: [],
      pages: [],
      media: [],
    };
    return computePower(labFromContent(content, settings)).poe;
  }

  it("adds up what every PoE port could ask for", () => {
    // 8 × 30 W at 802.3at is 240 W.
    const [load] = poeSwitch("at", 8, 400);
    expect(load!.demandW).toBeCloseTo(240);
    expect(load!.portCount).toBe(8);
    expect(load!.status).toBe("ok");
  });

  it("warns past 80% of the budget, before it is over", () => {
    // 8 × 30 W = 240 W against 250 W: inside the budget, past the derating.
    const [load] = poeSwitch("at", 8, 250);
    expect(load!.status).toBe("warning");
  });

  it("flags a switch that promises more than it has", () => {
    const [load] = poeSwitch("bt", 8, 200);
    expect(load!.demandW).toBeCloseTo(480);
    expect(load!.status).toBe("over");
  });

  it("says so in the report's warnings, where the breaker warnings go", () => {
    const content = labFromContent(
      {
        zones: [],
        racks: [
          {
            id: "r1",
            name: "Rack",
            vendor: "",
            model: "",
            formFactor: "19in",
            sitsOnRackId: null,
            uHeight: 12,
            uNumbering: "bottom-up",
            holeType: "square",
            mountingHardware: "cagenut",
            purposeMarkdown: "",
            sortOrder: 0,
            isPublic: true,
          },
        ],
        devices: [
          board("sw", "switch", {
            name: "Loft switch",
            uStart: 1,
            specs: { kind: "network", poeBudgetW: 60 },
          }),
        ],
        ports: Array.from({ length: 4 }, (_, i) => ({
          id: `p${i}`,
          deviceId: "sw",
          label: `GbE ${i + 1}`,
          kind: "rj45",
          speedMbps: 1000,
          poe: "at" as const,
          face: "front" as const,
          index: i,
          groupLabel: "",
          isUplink: false,
          notes: "",
        })),
        cables: [],
        workloads: [],
        wanLinks: [],
        pages: [],
        media: [],
      },
      settings,
    );

    const report = computePower(content);
    expect(report.warnings.some((w) => w.includes("Loft switch"))).toBe(true);
  });

  it("ignores a switch with no budget recorded, and ports with no PoE", () => {
    // Nothing to measure against.
    expect(poeSwitch("at", 8, undefined)).toHaveLength(0);
    // A budget but nothing drawing on it.
    expect(poeSwitch("none", 8, 400)).toHaveLength(0);
  });
});
