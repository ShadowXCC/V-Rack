import { catalogModel, expandPorts } from "@/lib/catalog";
import { deviceType, hostingOf } from "@/lib/specs/deviceTypes";
import type { MountWidth } from "@/lib/specs/mountWidth";
import { planCardPorts } from "@/lib/lab/cardPorts";
import { LOOSE_LAST } from "@/lib/lab/floor";
import { DEFAULT_PUBLIC_POLICY } from "@/lib/lab/policy";
import type { LabFile } from "@/lib/lab/labFile";
import { LAB_FILE_VERSION } from "@/lib/lab/labFile";
import type { DeviceSpecs } from "@/lib/specs/schemas";
import type { Adapter, CableDetails, CableType, PortKind } from "@/lib/specs/cabling";

/**
 * The demo lab seeded on first run.
 *
 * It is built here rather than hand-written as JSON so it stays type-checked
 * and pulls its hardware straight from the catalogue — which means the demo is
 * also a working test of the catalogue, the port expansion and the import path
 * every time someone installs V-Rack.
 *
 * The lab it describes is a plausible mid-sized homelab: one main 19" rack, a
 * 10" desk rack, a LackRack, some freestanding gear and a cloud VPS, wired
 * together well enough that the cable overlay and topology view have something
 * real to draw.
 */

interface DeviceSeed {
  id: string;
  rackId?: string | null;
  parentDeviceId?: string | null;
  catalogModelId?: string;
  typeSlug: string;
  name: string;
  vendor?: string;
  model?: string;
  mountStyle?: string;
  uStart?: number | null;
  uHeight?: number;
  face?: "front" | "rear" | "both";
  widthFraction?: string;
  mountWidth?: MountWidth;
  powerIdleW?: number | null;
  powerMaxW?: number | null;
  hostname?: string;
  primaryIp?: string;
  serialNumber?: string;
  notesMarkdown?: string;
  specs?: DeviceSpecs;
  status?: "active" | "standby" | "offline" | "retired" | "planned";
}

const ports: LabFile["lab"]["ports"] = [];
const devices: LabFile["lab"]["devices"] = [];
const cables: LabFile["lab"]["cables"] = [];
const workloads: LabFile["lab"]["workloads"] = [];

let sortCounter = 0;

/**
 * Creates a device, pulling U height, power figures, ports and default specs
 * from the catalogue entry when one is named — exactly what happens when a
 * hoster picks a model in the config tool.
 */
function device(seed: DeviceSeed): string {
  const model = seed.catalogModelId ? catalogModel(seed.catalogModelId) : null;

  const specs: DeviceSpecs =
    seed.specs ?? model?.defaultSpecs ?? { kind: "generic", fields: [] };

  devices.push({
    id: seed.id,
    rackId: seed.rackId ?? null,
    parentDeviceId: seed.parentDeviceId ?? null,
    catalogModelId: seed.catalogModelId ?? null,
    typeSlug: seed.typeSlug,
    name: seed.name,
    vendor: seed.vendor ?? model?.vendor ?? "",
    model: seed.model ?? model?.model ?? "",
    mountStyle:
      seed.mountStyle ??
      // What being carried means is the host's business — a shelf holds, a
      // board carries. The seeds are built in order, so the host is already
      // in `devices` by the time anything names it.
      (seed.parentDeviceId
        ? (hostingOf(
            devices.find((d) => d.id === seed.parentDeviceId)?.typeSlug ?? "shelf",
          )?.childMountStyle ?? "shelf")
        : seed.uStart != null
          ? "rackmount"
          : // No host and no unit. In a rack that is the unplaced state; in a
            // location there is nothing to be mounted to in the first place,
            // and the seeds that land there say so themselves.
            "rackmount"),
    uStart: seed.uStart ?? null,
    // `??` does not fall through on 0, and every catalogue entry for
    // something that does not bolt to rails records 0 — so reading it that way
    // gave a Pi no height at all. What it needs on a shelf is the type's own
    // default. Same bug, same fix, as `addDeviceFromCatalog`.
    uHeight:
      seed.uHeight ??
      ((model?.uHeight ?? 0) > 0
        ? model!.uHeight
        : deviceType(seed.typeSlug).defaultUHeight),
    face: seed.face ?? "both",
    widthFraction: seed.widthFraction ?? model?.widthFraction ?? "full",
    // Straight from the catalogue, so the demo doubles as a live test of
    // the widths it derives — a model that turned out to be too wide for
    // the rack it is seeded into would fail to place on a fresh install.
    mountWidth: seed.mountWidth ?? model?.mountWidth ?? "any",
    surfaceX: null,
    surfaceY: null,
    sortOrder: sortCounter++,
    powerIdleW: seed.powerIdleW ?? model?.powerIdleW ?? null,
    powerMaxW: seed.powerMaxW ?? model?.powerMaxW ?? null,
    hostname: seed.hostname ?? "",
    primaryIp: seed.primaryIp ?? "",
    macAddress: "",
    managementUrl: "",
    serialNumber: seed.serialNumber ?? "",
    assetTag: "",
    firmwareVersion: "",
    purchasedAt: null,
    priceCents: null,
    warrantyUntil: null,
    status: seed.status ?? "active",
    specs,
    notesMarkdown: seed.notesMarkdown ?? "",
    privateNotes: "",
    imageId: null,
    isPublic: true,
  });

  if (model) {
    for (const port of expandPorts(model.ports)) {
      ports.push({
        id: `${seed.id}-p${port.index}`,
        deviceId: seed.id,
        label: port.label,
        kind: port.kind,
        speedMbps: port.speedMbps,
        poe: port.poe,
        face: port.face,
        index: port.index,
        groupLabel: port.groupLabel,
        isUplink: port.isUplink,
        notes: "",
      });
    }
  }

  // A NIC in its specs gets its ports the way a save in the editor makes
  // them, so the seeded rows are exactly the ones editing the card would keep.
  const cardPorts = planCardPorts({
    deviceId: seed.id,
    before: null,
    after: specs,
    existing: ports
      .filter((p) => p.deviceId === seed.id)
      .map((p) => ({ ...p, speedMbps: p.speedMbps ?? null })),
  });
  for (const port of cardPorts.create) {
    ports.push({
      id: port.id,
      deviceId: seed.id,
      label: port.label,
      kind: port.kind,
      speedMbps: port.speedMbps,
      poe: port.poe,
      face: port.face,
      index: port.index,
      groupLabel: port.groupLabel,
      isUplink: port.isUplink,
      notes: "",
    });
  }

  return seed.id;
}

/** Finds a device's port by its label, so cabling reads like a patch schedule. */
function port(deviceId: string, label: string): string {
  const found = ports.find(
    (p) => p.deviceId === deviceId && p.label.toLowerCase() === label.toLowerCase(),
  );
  if (!found) {
    throw new Error(`Demo lab: no port "${label}" on ${deviceId}`);
  }
  return found.id;
}

/**
 * Adds a port the catalogue entry does not have — something fitted after
 * purchase, like a Wi-Fi card in a desktop.
 */
function extraPort(deviceId: string, label: string, kind: PortKind): string {
  const index = ports.filter((p) => p.deviceId === deviceId).length;
  const id = `${deviceId}-p${index}`;
  ports.push({
    id,
    deviceId,
    label,
    kind,
    speedMbps: null,
    poe: "none",
    face: "rear",
    index,
    groupLabel: "",
    isUplink: false,
    notes: "",
  });
  return id;
}

function cable(
  a: string,
  b: string,
  medium: CableType,
  options: {
    speed?: number;
    label?: string;
    lengthCm?: number;
    aAdapter?: Adapter;
    bAdapter?: Adapter;
    details?: CableDetails;
  } = {},
): void {
  cables.push({
    id: `c${cables.length + 1}`,
    aPortId: a,
    bPortId: b,
    medium,
    aAdapter: options.aAdapter ?? null,
    bAdapter: options.bAdapter ?? null,
    details: options.details ?? {},
    lengthCm: options.lengthCm ?? null,
    colorHex: null,
    negotiatedSpeedMbps: options.speed ?? null,
    label: options.label ?? "",
    notes: "",
    isPublic: true,
  });
}

function workload(seed: {
  id: string;
  deviceId: string;
  parentWorkloadId?: string;
  kind: "os" | "hypervisor" | "vm" | "container" | "service";
  name: string;
  vendor?: string;
  version?: string;
  role?: string;
  vcpu?: number;
  ramMb?: number;
  diskGb?: number;
}): string {
  workloads.push({
    id: seed.id,
    deviceId: seed.deviceId,
    parentWorkloadId: seed.parentWorkloadId ?? null,
    kind: seed.kind,
    name: seed.name,
    vendor: seed.vendor ?? "",
    version: seed.version ?? "",
    role: seed.role ?? "",
    vcpu: seed.vcpu ?? null,
    ramMb: seed.ramMb ?? null,
    diskGb: seed.diskGb ?? null,
    url: "",
    notesMarkdown: "",
    sortOrder: workloads.length,
    isPublic: true,
  });
  return seed.id;
}

export function buildDemoLab(): LabFile {
  // Reset so the builder is safe to call more than once in one process.
  devices.length = 0;
  ports.length = 0;
  cables.length = 0;
  workloads.length = 0;
  sortCounter = 0;

  /* ---------------------------------------------------------------------- */
  /* Main 19" rack                                                          */
  /* ---------------------------------------------------------------------- */

  const patch = device({
    id: "d-patch",
    rackId: "r-main",
    catalogModelId: "patch-panel-24-cat6",
    typeSlug: "patch-panel",
    name: "Patch panel",
    uStart: 24,
    face: "front",
    notesMarkdown:
      "Everything punched down here runs back to wall plates around the house.",
  });

  device({
    id: "d-brush",
    rackId: "r-main",
    catalogModelId: "brush-panel-1u",
    typeSlug: "brush-panel",
    name: "Cable pass-through",
    uStart: 23,
  });

  const coreSwitch = device({
    id: "d-switch",
    rackId: "r-main",
    catalogModelId: "ubiquiti-usw-pro-24-poe",
    typeSlug: "switch",
    name: "Core switch",
    uStart: 22,
    hostname: "sw-core",
    primaryIp: "10.0.10.2",
    serialNumber: "UI-2049-8831-A",
    notesMarkdown:
      "PoE for the cameras and access points. The two SFP+ ports are the link to the desk rack.",
  });

  const gateway = device({
    id: "d-gateway",
    rackId: "r-main",
    catalogModelId: "ubiquiti-udm-se",
    typeSlug: "firewall",
    name: "Gateway",
    uStart: 21,
    hostname: "udm-se",
    primaryIp: "10.0.10.1",
    serialNumber: "UI-7712-0043-C",
    notesMarkdown:
      "Routing, IDS and the UniFi controller. Fibre from the street lands on the SFP+ WAN port.",
  });

  const bigServer = device({
    id: "d-r730",
    rackId: "r-main",
    catalogModelId: "dell-poweredge-r730xd",
    typeSlug: "server",
    name: "Hypervisor",
    uStart: 19,
    hostname: "pve-01",
    primaryIp: "10.0.10.10",
    serialNumber: "DELL-7XK2M93",
    notesMarkdown:
      "The workhorse. Bought used for less than a new mini PC and it has outlived two of them.",
  });

  const smallServer = device({
    id: "d-r630",
    rackId: "r-main",
    catalogModelId: "dell-poweredge-r630",
    typeSlug: "server",
    name: "Compute node",
    uStart: 18,
    hostname: "pve-02",
    primaryIp: "10.0.10.11",
    serialNumber: "DELL-4PQ8L21",
    status: "standby",
    notesMarkdown: "Second cluster node. Powered down unless something needs migrating.",
  });

  device({
    id: "d-shelf-storage",
    rackId: "r-main",
    catalogModelId: "dell-powervault-md1200",
    typeSlug: "disk-shelf",
    name: "Disk shelf",
    uStart: 16,
    notesMarkdown: "Twelve bays of spinning rust hanging off the R730xd's HBA.",
  });

  const shelf = device({
    id: "d-shelf",
    rackId: "r-main",
    catalogModelId: "shelf-vented-1u",
    typeSlug: "shelf",
    name: "Equipment shelf",
    // U13 rather than U14: this shelf takes its unit to itself and reserves
    // the one its contents stand in above it, so it spans U13-U14 and leaves
    // U15 clear between it and the disk shelf at U16-17. The LackRack's shelf
    // shows the other kind.
    uStart: 13,
    specs: { kind: "shelf", style: "vented", depthMm: 450, maxLoadKg: 35, sharesUnit: false },
    notesMarkdown:
      "Takes a unit to itself; everything on it stands in the unit above.",
  });

  device({
    id: "d-pi-1",
    parentDeviceId: shelf,
    rackId: "r-main",
    catalogModelId: "raspberry-pi-5",
    typeSlug: "sbc",
    name: "pi-dns",
    hostname: "pi-dns",
    primaryIp: "10.0.10.30",
    uStart: null,
    mountStyle: "shelf",
  });

  // A HAT on a Pi on a shelf: three levels deep, so the demo lab exercises
  // nested hosting on every seed, import and end-to-end run rather than
  // leaving it to a unit test.
  device({
    id: "d-pi-hat",
    parentDeviceId: "d-pi-1",
    rackId: "r-main",
    catalogModelId: "raspberry-pi-poe-plus-hat-f",
    typeSlug: "expansion-board",
    name: "pi-dns PoE HAT",
    uStart: null,
    notesMarkdown: "Lets the Pi run off the switch rather than a wall wart.",
  });

  device({
    id: "d-pi-2",
    parentDeviceId: shelf,
    rackId: "r-main",
    catalogModelId: "raspberry-pi-4b",
    typeSlug: "sbc",
    name: "pi-monitor",
    hostname: "pi-monitor",
    primaryIp: "10.0.10.31",
    uStart: null,
    mountStyle: "shelf",
  });

  device({
    id: "d-minipc",
    parentDeviceId: shelf,
    rackId: "r-main",
    catalogModelId: "lenovo-thinkcentre-m920q",
    typeSlug: "mini-pc",
    name: "backup-target",
    hostname: "pbs",
    primaryIp: "10.0.10.20",
    uStart: null,
    mountStyle: "shelf",
  });

  // Heavy things live at the bottom of a real rack, both for the centre of
  // gravity and because that is where the power comes in.
  device({
    id: "d-ups",
    rackId: "r-main",
    catalogModelId: "apc-smt1500rm2u",
    typeSlug: "ups",
    name: "UPS",
    uStart: 1,
    notesMarkdown:
      "About twenty minutes of runtime — long enough to ride out a blip or shut down cleanly.",
  });

  const pdu = device({
    id: "d-pdu",
    rackId: "r-main",
    catalogModelId: "generic-rack-pdu-16",
    typeSlug: "pdu",
    name: "Rack PDU",
    uStart: 3,
    face: "rear",
  });

  device({
    id: "d-blank-1",
    rackId: "r-main",
    catalogModelId: "blank-panel-2u",
    typeSlug: "blank-panel",
    name: "Blanking panels",
    uStart: 4,
    notesMarkdown: "Airflow management — stops the servers breathing their own exhaust.",
  });

  device({
    id: "d-lab-switch",
    rackId: "r-main",
    catalogModelId: "mikrotik-crs326-24g-2s",
    typeSlug: "switch",
    name: "Lab switch",
    uStart: 6,
    hostname: "sw-lab",
    primaryIp: "10.0.10.4",
    notesMarkdown: "Isolated VLAN for whatever is being broken this week.",
  });

  device({
    id: "d-console",
    rackId: "r-main",
    catalogModelId: "rack-console-1u",
    typeSlug: "kvm",
    name: "Rack console",
    uStart: 8,
    notesMarkdown: "Slide-out keyboard and screen for when the network is the thing that is broken.",
  });

  /* ---------------------------------------------------------------------- */
  /* 10" desk rack                                                          */
  /* ---------------------------------------------------------------------- */

  const deskSwitch = device({
    id: "d-crs309",
    rackId: "r-desk",
    catalogModelId: "mikrotik-crs309-1g-8s",
    typeSlug: "switch",
    name: "10G aggregation",
    uStart: 8,
    widthFraction: "full",
    hostname: "sw-desk",
    primaryIp: "10.0.10.3",
    notesMarkdown: "Fanless, which is the entire reason it lives on the desk and not in the closet.",
  });

  device({
    id: "d-flexmini",
    rackId: "r-desk",
    catalogModelId: "ubiquiti-usw-flex-mini",
    typeSlug: "switch",
    name: "Desk switch",
    uStart: 7,
    widthFraction: "half-left",
  });

  device({
    id: "d-pikvm",
    rackId: "r-desk",
    catalogModelId: "pikvm-v4-mini",
    typeSlug: "kvm",
    name: "PiKVM",
    uStart: 7,
    widthFraction: "half-right",
    uHeight: 1,
    hostname: "pikvm",
    primaryIp: "10.0.10.40",
    notesMarkdown: "BIOS-level access to the hypervisor from anywhere, which has saved a drive to the closet more than once.",
  });

  device({
    id: "d-desk-pdu",
    rackId: "r-desk",
    catalogModelId: "generic-power-strip",
    typeSlug: "pdu",
    name: "Desk power",
    uStart: 1,
    uHeight: 1,
  });

  /* ---------------------------------------------------------------------- */
  /* LackRack                                                               */
  /* ---------------------------------------------------------------------- */

  device({
    id: "d-lack-nas",
    rackId: "r-lack",
    catalogModelId: "hpe-microserver-gen10-plus",
    typeSlug: "tower-pc",
    name: "Media NAS",
    uStart: 6,
    uHeight: 2,
    mountStyle: "rackmount",
    hostname: "nas",
    primaryIp: "10.0.10.15",
    notesMarkdown: "Sits inside the Lack table because it would not fit anywhere else.",
  });

  device({
    id: "d-lack-sw",
    rackId: "r-lack",
    catalogModelId: "tp-link-tl-sg108",
    typeSlug: "switch",
    name: "Lounge switch",
    uStart: 4,
    uHeight: 1,
    mountStyle: "rackmount",
  });

  // A shelf sharing its unit: the UPS stands in the shelf's own U1, so the
  // pair fills U1-U2 and U3 stays free.
  const lackShelf = device({
    id: "d-lack-shelf",
    rackId: "r-lack",
    catalogModelId: "shelf-cantilever-1u",
    typeSlug: "shelf",
    name: "Lack shelf",
    uStart: 1,
  });

  device({
    id: "d-lack-ups",
    parentDeviceId: lackShelf,
    rackId: "r-lack",
    catalogModelId: "apc-smart-ups-750va",
    typeSlug: "ups",
    name: "Lounge UPS",
    uStart: null,
    notesMarkdown: "Too deep to bolt to table legs, so it sits on a shelf instead.",
  });

  /* ---------------------------------------------------------------------- */
  /* Cloud and freestanding                                                 */
  /* ---------------------------------------------------------------------- */

  device({
    id: "d-rack-monitor",
    rackId: "r-main-top",
    catalogModelId: "monitor-generic-24",
    typeSlug: "monitor",
    name: "Console monitor",
    uStart: null,
    mountStyle: "none",
    notesMarkdown:
      "Stood on the top of the rack next to the keyboard, for when something will not come up on the network.",
  });

  // Two more on the rack's lid, so the top of the rack is something with an
  // arrangement rather than a single item. The mini PC is deliberately a
  // different silhouette from the monitor: a surface bottom-aligns what is on
  // it, so a row of mixed heights is the case worth having in front of you.
  device({
    id: "d-rack-kvm",
    rackId: "r-main-top",
    catalogModelId: "pikvm-v4-mini",
    typeSlug: "kvm",
    name: "PiKVM",
    uStart: null,
    mountStyle: "none",
    notesMarkdown:
      "Out-of-band access to whatever is plugged into it, for when the console monitor is not enough.",
  });

  device({
    id: "d-rack-minipc",
    rackId: "r-main-top",
    catalogModelId: "dell-optiplex-micro-5070",
    typeSlug: "mini-pc",
    name: "Bench box",
    uStart: null,
    mountStyle: "none",
    hostname: "bench",
    notesMarkdown:
      "Sits on the rack for reimaging things. Never has the same operating system twice.",
  });

  // Ceiling-mounted in the hallway, so it stands on the floor plan with the
  // other freestanding kit. Its radio is the one port that takes many links.
  device({
    id: "d-ap",
    rackId: null,
    catalogModelId: "ubiquiti-u6-pro",
    typeSlug: "access-point",
    name: "Hallway AP",
    uStart: null,
    mountStyle: "none",
    hostname: "ap-hallway",
    primaryIp: "10.0.10.20",
  });

  device({
    id: "d-vps",
    rackId: "r-cloud",
    catalogModelId: "cloud-vps-generic",
    typeSlug: "cloud-instance",
    name: "Edge VPS",
    uStart: null,
    mountStyle: "none",
    notesMarkdown:
      "Public entry point. Nothing at home is exposed directly — this terminates the tunnel instead.",
    specs: {
      kind: "cloud",
      provider: "Hetzner",
      region: "Falkenstein",
      plan: "CX22",
      vcpu: 2,
      ramGb: 4,
      storageGb: 40,
      monthlyCostCents: 490,
      publicIp: true,
      purpose: "Reverse proxy and WireGuard endpoint",
    },
  });

  // A second thing in the cloud, so that list is also something you can put
  // in an order.
  device({
    id: "d-vps-backup",
    rackId: "r-cloud",
    catalogModelId: "backblaze-b2",
    typeSlug: "cloud-storage",
    name: "Offsite backup",
    uStart: null,
    mountStyle: "none",
    notesMarkdown:
      "Where the nightly snapshots go. Deliberately a different provider from the edge VPS.",
    specs: {
      kind: "cloud",
      provider: "Backblaze",
      region: "eu-central",
      plan: "B2",
      // No vcpu or ram: object storage is not a machine, and claiming zero of
      // something is a different statement from not having it.
      storageGb: 2000,
      monthlyCostCents: 1200,
      publicIp: false,
      purpose: "Offsite copy of the NAS",
    },
  });

  device({
    id: "d-workstation",
    rackId: null,
    catalogModelId: "custom-tower-pc",
    typeSlug: "tower-pc",
    name: "Workstation",
    uStart: null,
    mountStyle: "none",
    hostname: "desktop",
    primaryIp: "10.0.20.50",
    notesMarkdown: "Not really lab kit, but it is plugged into the same switch so it belongs on the diagram.",
    specs: {
      kind: "compute",
      cpu: {
        brand: "AMD",
        name: "Ryzen 9 7900X",
        socket: "AM5",
        count: 1,
        cores: 12,
        threads: 24,
        baseClockGhz: 4.7,
        boostClockGhz: 5.6,
        tdpW: 170,
      },
      ram: [
        { type: "ddr5", moduleCount: 2, gbPerModule: 32, speedMts: 6000, channels: 2 },
      ],
      storage: [
        { label: "OS", protocol: "nvme", medium: "ssd", formFactor: "m.2-2280", count: 1, capacityTb: 2 },
      ],
      pcie: [
        { name: "Radeon RX 7800 XT", kind: "gpu", generation: "4", lanes: 16, vramGb: 16 },
        {
          id: "x520",
          name: "Intel X520-DA2",
          kind: "nic",
          generation: "2",
          lanes: 8,
          portKind: "sfp+",
          portCount: 2,
          portSpeedMbps: 10_000,
        },
      ],
      psu: { brand: "Corsair", name: "RM850x", wattage: 850, count: 1, efficiency: "80+ Gold", modular: "full" },
      cooler: { brand: "Noctua", name: "NH-D15", kind: "air" },
    },
  });

  /* ---------------------------------------------------------------------- */
  /* Cabling                                                                */
  /* ---------------------------------------------------------------------- */

  // Uplink from the gateway into the core switch.
  cable(port(gateway, "LAN SFP+"), port(coreSwitch, "SFP+ 1"), "dac", {
    speed: 10000,
    label: "Gateway uplink",
    lengthCm: 50,
  });

  // The 10G run between racks — this is the cable the overlay exists to draw.
  cable(port(coreSwitch, "SFP+ 2"), port(deskSwitch, "SFP+ 1"), "fiber-om4", {
    speed: 10000,
    label: "Closet → desk",
    lengthCm: 1500,
  });

  cable(port(coreSwitch, "Port 1"), port(bigServer, "GbE 1"), "cat6", {
    speed: 1000,
    lengthCm: 100,
  });
  cable(port(coreSwitch, "Port 2"), port(bigServer, "iDRAC"), "cat6", {
    speed: 1000,
    label: "iDRAC",
    lengthCm: 100,
  });
  cable(port(coreSwitch, "Port 3"), port(smallServer, "GbE 1"), "cat6", {
    speed: 1000,
    lengthCm: 100,
  });
  cable(port(coreSwitch, "Port 4"), port("d-minipc", "LAN"), "cat6", {
    speed: 1000,
    lengthCm: 80,
  });
  cable(port(coreSwitch, "Port 5"), port("d-pi-1", "LAN"), "cat6", {
    speed: 1000,
    lengthCm: 60,
  });
  cable(port(coreSwitch, "Port 6"), port("d-pi-2", "LAN"), "cat6", {
    speed: 1000,
    lengthCm: 60,
  });
  cable(port(coreSwitch, "Port 7"), port(patch, "Port 1"), "cat6", {
    speed: 1000,
    label: "To house wiring",
    lengthCm: 50,
  });
  cable(port(deskSwitch, "Mgmt"), port("d-flexmini", "Port 1"), "cat6", {
    speed: 1000,
    lengthCm: 30,
  });
  cable(port("d-flexmini", "Port 2"), port("d-pikvm", "LAN"), "cat6", {
    speed: 1000,
    lengthCm: 30,
  });
  cable(port("d-flexmini", "Port 3"), port("d-workstation", "LAN"), "cat6a", {
    speed: 2500,
    lengthCm: 200,
  });
  cable(port(patch, "Port 2"), port("d-lack-sw", "Port 1"), "cat6", {
    speed: 1000,
    label: "To lounge",
    lengthCm: 1200,
  });
  cable(port("d-lack-sw", "Port 2"), port("d-lack-nas", "GbE 1"), "cat6", {
    speed: 1000,
    lengthCm: 50,
  });
  cable(port(coreSwitch, "Port 8"), port("d-ap", "Uplink"), "cat6", {
    speed: 1000,
    label: "Hallway AP",
    lengthCm: 1800,
    details: { shielding: "utp" },
  });

  // Wi-Fi is recorded like any other link: radio to radio, drawn dashed.
  cable(
    port("d-ap", "Wi-Fi"),
    extraPort("d-workstation", "Wi-Fi", "wifi"),
    "wireless",
    { speed: 2400, details: { band: "5", wifiStandard: "6" } },
  );

  // The tunnel the edge VPS exists for: nothing at home is exposed, so
  // traffic reaches the lab through WireGuard instead. It has no cable to
  // draw, and neither end has a jack for it.
  cable(
    extraPort(gateway, "WireGuard", "tunnel"),
    extraPort("d-vps", "WireGuard", "tunnel"),
    "tunnel",
    { label: "wg0", details: { protocol: "wireguard" } },
  );

  // Display runs on the rack's lid. The PiKVM captures HDMI, so the bench
  // box reaches it through an adapter on its DisplayPort.
  cable(port("d-rack-minipc", "DisplayPort 1"), port("d-rack-monitor", "DisplayPort"), "displayport", {
    lengthCm: 100,
    details: { version: "1.4" },
  });
  cable(port("d-rack-minipc", "DisplayPort 2"), port("d-rack-kvm", "HDMI In"), "hdmi", {
    lengthCm: 50,
    aAdapter: "dp-hdmi",
  });

  // Power. These follow the same port-to-port model, which is what lets the
  // power view roll draw up per PDU circuit.
  cable(port(pdu, "Bank A 1"), port(bigServer, "PSU 1"), "power", { lengthCm: 90 });
  cable(port(pdu, "Bank A 2"), port(bigServer, "PSU 2"), "power", { lengthCm: 90 });
  cable(port(pdu, "Bank A 3"), port(smallServer, "PSU 1"), "power", { lengthCm: 90 });
  cable(port(pdu, "Bank A 4"), port("d-shelf-storage", "PSU 1"), "power", { lengthCm: 90 });
  cable(port(pdu, "Bank B 1"), port(coreSwitch, "Power"), "power", { lengthCm: 60 });
  cable(port(pdu, "Bank B 2"), port(gateway, "Power"), "power", { lengthCm: 60 });
  cable(port("d-desk-pdu", "Outlet 1"), port(deskSwitch, "DC"), "dc", {
    lengthCm: 150,
    label: "Desk rack power",
    details: { wattage: 30 },
  });

  /* ---------------------------------------------------------------------- */
  /* Software stack                                                         */
  /* ---------------------------------------------------------------------- */

  const pve = workload({
    id: "w-pve",
    deviceId: bigServer,
    kind: "hypervisor",
    name: "Proxmox VE",
    vendor: "Proxmox",
    version: "8.3",
    role: "Virtualisation host",
  });

  const truenas = workload({
    id: "w-truenas",
    deviceId: bigServer,
    parentWorkloadId: pve,
    kind: "vm",
    name: "TrueNAS SCALE",
    vendor: "iXsystems",
    version: "24.10",
    role: "Storage",
    vcpu: 4,
    ramMb: 32768,
    diskGb: 64,
  });
  workload({
    id: "w-smb",
    deviceId: bigServer,
    parentWorkloadId: truenas,
    kind: "service",
    name: "SMB shares",
    role: "File sharing",
  });

  const dockerVm = workload({
    id: "w-docker-vm",
    deviceId: bigServer,
    parentWorkloadId: pve,
    kind: "vm",
    name: "Ubuntu Server",
    vendor: "Canonical",
    version: "24.04 LTS",
    role: "Container host",
    vcpu: 8,
    ramMb: 16384,
    diskGb: 200,
  });
  const docker = workload({
    id: "w-docker",
    deviceId: bigServer,
    parentWorkloadId: dockerVm,
    kind: "container",
    name: "Docker",
    version: "27",
    role: "Container runtime",
  });
  workload({
    id: "w-jellyfin",
    deviceId: bigServer,
    parentWorkloadId: docker,
    kind: "service",
    name: "Jellyfin",
    role: "Media server",
  });
  workload({
    id: "w-immich",
    deviceId: bigServer,
    parentWorkloadId: docker,
    kind: "service",
    name: "Immich",
    role: "Photo library",
  });
  workload({
    id: "w-vrack",
    deviceId: bigServer,
    parentWorkloadId: docker,
    kind: "service",
    name: "V-Rack",
    role: "This page",
  });

  workload({
    id: "w-pve2",
    deviceId: smallServer,
    kind: "hypervisor",
    name: "Proxmox VE",
    vendor: "Proxmox",
    version: "8.3",
    role: "Cluster node",
  });

  const piOs = workload({
    id: "w-pi-os",
    deviceId: "d-pi-1",
    kind: "os",
    name: "Raspberry Pi OS",
    version: "Bookworm",
    role: "Linux",
  });
  workload({
    id: "w-pihole",
    deviceId: "d-pi-1",
    parentWorkloadId: piOs,
    kind: "service",
    name: "Pi-hole",
    role: "DNS filtering",
  });

  const monitorOs = workload({
    id: "w-monitor-os",
    deviceId: "d-pi-2",
    kind: "os",
    name: "Debian",
    version: "12 (Bookworm)",
    role: "Linux",
  });
  workload({
    id: "w-kuma",
    deviceId: "d-pi-2",
    parentWorkloadId: monitorOs,
    kind: "service",
    name: "Uptime Kuma",
    role: "Monitoring",
  });
  workload({
    id: "w-grafana",
    deviceId: "d-pi-2",
    parentWorkloadId: monitorOs,
    kind: "service",
    name: "Grafana",
    role: "Dashboards",
  });

  workload({
    id: "w-pbs",
    deviceId: "d-minipc",
    kind: "os",
    name: "Proxmox Backup Server",
    vendor: "Proxmox",
    version: "3.3",
    role: "Backups",
  });

  const vpsOs = workload({
    id: "w-vps-os",
    deviceId: "d-vps",
    kind: "os",
    name: "Debian",
    version: "12 (Bookworm)",
    role: "Linux",
  });
  workload({
    id: "w-wireguard",
    deviceId: "d-vps",
    parentWorkloadId: vpsOs,
    kind: "service",
    name: "WireGuard",
    role: "VPN endpoint",
  });
  workload({
    id: "w-traefik",
    deviceId: "d-vps",
    parentWorkloadId: vpsOs,
    kind: "service",
    name: "Traefik",
    role: "Reverse proxy",
  });

  /* ---------------------------------------------------------------------- */

  return {
    version: LAB_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    generator: "V-Rack demo",
    lab: {
      zones: [
        { id: "z-closet", name: "Office closet", description: "Where the loud things live.", sortOrder: 0 },
        { id: "z-desk", name: "Desk", description: "Quiet enough to sit next to.", sortOrder: 1 },
        { id: "z-lounge", name: "Lounge", description: "", sortOrder: 2 },
      ],
      racks: [
        {
          id: "r-main",
          zoneId: "z-closet",
          name: "Main rack",
          vendor: "",
          model: "",
          formFactor: "19in",
          sitsOnRackId: null,
          uHeight: 24,
          uNumbering: "bottom-up",
          holeType: "square",
          mountingHardware: "cagenut",
          widthMm: null,
          depthMm: 600,
          frameStyle: "4-post",
          purposeMarkdown:
            "The core of the lab: routing, switching, virtualisation and bulk storage. It is a 24U open frame rather than a cabinet because the closet has no room for doors, and honestly it runs cooler this way.",
          imageId: null,
          sortOrder: 0,
          isPublic: true,
        },
        {
          id: "r-desk",
          zoneId: "z-desk",
          name: "Desk rack",
          vendor: "",
          model: "",
          formFactor: "10in",
          sitsOnRackId: null,
          uHeight: 8,
          uNumbering: "bottom-up",
          holeType: "round",
          mountingHardware: "bolt",
          widthMm: null,
          depthMm: 300,
          purposeMarkdown:
            "A 10\" mini rack on the desk holding the things that need to be fanless and within reach.",
          imageId: null,
          sortOrder: 1,
          isPublic: true,
        },
        {
          id: "r-lack",
          zoneId: "z-lounge",
          name: "LackRack",
          vendor: "",
          model: "",
          formFactor: "lack",
          sitsOnRackId: null,
          uHeight: 8,
          uNumbering: "bottom-up",
          holeType: "round",
          mountingHardware: "bolt",
          widthMm: null,
          depthMm: 550,
          purposeMarkdown:
            "An IKEA Lack side table. Its inner width is just over 19\", so rack gear bolts straight to the legs — it holds the media NAS and the lounge switch, and doubles as an actual table.",
          imageId: null,
          sortOrder: 2,
          isPublic: true,
        },
        {
          // The flat top of the main rack. Things stood on it are beside the
          // rack's contents rather than in them, so they claim no units — the
          // reason this is a location and not a mount style.
          id: "r-main-top",
          zoneId: "z-closet",
          name: "Top of the main rack",
          vendor: "",
          model: "",
          formFactor: "rack-top",
          sitsOnRackId: "r-main",
          uHeight: 0,
          uNumbering: "bottom-up",
          holeType: "square",
          mountingHardware: "none",
          widthMm: null,
          depthMm: 600,
          purposeMarkdown:
            "Where the console monitor and the odd bit of kit end up when there is no unit free for them.",
          imageId: null,
          sortOrder: 1,
          isPublic: true,
        },
        {
          id: "r-cloud",
          zoneId: null,
          name: "Cloud",
          vendor: "",
          model: "",
          formFactor: "cloud",
          sitsOnRackId: null,
          uHeight: 0,
          uNumbering: "bottom-up",
          holeType: "square",
          mountingHardware: "none",
          widthMm: null,
          depthMm: null,
          purposeMarkdown:
            "Not in the room, but part of the stack: the public edge everything at home hides behind.",
          imageId: null,
          sortOrder: 3,
          isPublic: true,
        },
      ],
      devices,
      ports,
      cables,
      workloads,
      wanLinks: [
        {
          id: "wan-1",
          name: "Fibre",
          provider: "Local fibre ISP",
          medium: "fiber-os2",
          downMbps: 1000,
          upMbps: 1000,
          staticIp: false,
          monthlyCostCents: 6000,
          handoffPortId: `${gateway}-p1`,
          notes: "Symmetric gigabit, handed off on the SFP+ WAN port.",
          isPublic: true,
          sortOrder: 0,
        },
      ],
      pages: [
        {
          id: "p-about",
          slug: "about",
          title: "About this lab",
          summary: "Why any of this exists.",
          bodyMarkdown: DEMO_ABOUT,
          isPublic: true,
          showInNav: true,
          sortOrder: 0,
        },
        {
          id: "p-choices",
          slug: "choices",
          title: "Why these choices",
          summary: "Proxmox, used enterprise gear, and a table as a rack.",
          bodyMarkdown: DEMO_CHOICES,
          isPublic: true,
          showInNav: true,
          sortOrder: 1,
        },
      ],
      media: [],
    },
    settings: {
      siteTitle: "My Homelab",
      ownerName: "",
      tagline: "Documented with V-Rack",
      projectUrl: "https://github.com/ShadowXCC/V-Rack",
      ownerUrl: "",
      defaultTheme: "dark",
      kioskEnabled: true,
      kioskDwellMs: 6000,
      kioskIdleMs: 60000,
      topologyExportEnabled: false,
      publicPolicy: DEFAULT_PUBLIC_POLICY,
      energyCostPerKwh: 0.15,
      currency: "USD",
      looseSortOrder: LOOSE_LAST,
    },
  };
}

const DEMO_ABOUT = `## This is demo data

Everything you are looking at was seeded when V-Rack first started, so the app
has something to show before you have entered anything. Wipe it from
**Settings → Danger zone** whenever you are ready to document your own lab.

The demo describes a fairly ordinary setup: one 24U rack in a closet doing the
real work, a small fanless rack on the desk, an IKEA table pressed into service
as a third rack, and a cheap VPS acting as the public front door.

## What to try

- Click any device to open its details, then follow one of its connections.
- Switch between the **front** and **rear** faces — cabling is drawn from the
  real port positions on the rear.
- Open the **Network** view to see the topology built from those same cables.
- Open **Stats** for the power budget, including a warning if a PDU circuit is
  oversubscribed.
`;

const DEMO_CHOICES = `## Used enterprise gear over new consumer gear

The R730xd cost less than a new mini PC with the same memory capacity, takes
ECC, has out-of-band management, and has twelve drive bays. The trade is noise
and idle power draw, which is why it lives in a closet and not under the desk.

## Proxmox rather than ESXi

Free, no licence to renew, ZFS support out of the box, and the backup server is
a first-class piece of software rather than an afterthought. The cluster is two
nodes, which is technically wrong — quorum wants three — so the second node
stays off unless something needs migrating.

## A table as a rack

The LackRack is a real thing: an IKEA Lack side table's inner width is just over
19 inches, so standard rack gear bolts straight to the legs. It cost about the
price of two rack screws and holds the media NAS in the lounge without looking
like equipment.

## Nothing at home is exposed

The only thing with a public address is a €5 VPS. It terminates a WireGuard
tunnel and reverse-proxies the handful of services that need to be reachable, so
the home connection has no inbound ports open at all.
`;
