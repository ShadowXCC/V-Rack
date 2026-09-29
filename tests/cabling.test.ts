import { describe, expect, it } from "vitest";
import {
  adapterThatFixes,
  CABLE_TYPE_DEFS,
  CABLE_TYPES,
  checkConnection,
  dashArray,
  describeDetails,
  detailsFor,
  hasJack,
  nextLabel,
  PORT_KIND_DEFS,
  PORT_KINDS,
  portCapacity,
  portKindFits,
  typesBetween,
  type CableEnd,
} from "@/lib/specs/cabling";
import { isNetworkPortKind, isPowerPortKind } from "@/lib/specs/common";
import { buildDemoLab } from "@/lib/demo/demoLab";

const end = (kind: string, adapter: string | null = null, deviceTypeSlug = "server"): CableEnd => ({
  kind,
  adapter,
  deviceTypeSlug,
});

const fits = (type: string, a: CableEnd, b: CableEnd) => checkConnection(type, a, b).ok;

describe("vocabulary", () => {
  it("defines every port kind and cable type", () => {
    expect(Object.keys(PORT_KIND_DEFS).sort()).toEqual([...PORT_KINDS].sort());
    expect(Object.keys(CABLE_TYPE_DEFS).sort()).toEqual([...CABLE_TYPES].sort());
  });

  it("keeps radios and punch blocks out of the network port count", () => {
    expect(isNetworkPortKind("rj45")).toBe(true);
    expect(isNetworkPortKind("sfp+")).toBe(true);
    expect(isNetworkPortKind("lc")).toBe(true);
    expect(isNetworkPortKind("wifi")).toBe(false);
    expect(isNetworkPortKind("punch-down")).toBe(false);
    expect(isNetworkPortKind("hdmi")).toBe(false);
  });

  it("counts inlets and DC jacks as power ports", () => {
    expect(isPowerPortKind("c14")).toBe(true);
    expect(isPowerPortKind("dc-barrel")).toBe(true);
    expect(isPowerPortKind("rj45")).toBe(false);
  });
});

describe("networking", () => {
  it("runs copper between RJ45 jacks and punch blocks", () => {
    expect(fits("cat6", end("rj45"), end("rj45"))).toBe(true);
    expect(fits("cat6", end("rj45"), end("punch-down"))).toBe(true);
  });

  it("assumes the module in a cage, for copper and fiber alike", () => {
    expect(fits("cat6", end("sfp+"), end("rj45"))).toBe(true);
    expect(fits("cat6a", end("qsfp28"), end("rj45"))).toBe(true);
    expect(fits("fiber-om4", end("sfp+"), end("sfp28"))).toBe(true);
    expect(fits("fiber-os2", end("sfp"), end("sc"))).toBe(true);
    expect(fits("fiber-om3", end("lc"), end("sc"))).toBe(true);
  });

  it("keeps copper off fiber jacks and fiber off RJ45", () => {
    expect(checkConnection("cat6", end("rj45"), end("lc"))).toEqual({
      ok: false,
      reason: "LC can't take Cat6.",
    });
    expect(fits("fiber-om4", end("rj45"), end("lc"))).toBe(false);
  });

  it("only puts a DAC in cages of one size", () => {
    expect(fits("dac", end("sfp+"), end("sfp+"))).toBe(true);
    expect(fits("dac", end("sfp+"), end("rj45"))).toBe(false);
    expect(checkConnection("dac", end("qsfp+"), end("sfp+"))).toEqual({
      ok: false,
      reason: "DAC can't join QSFP to SFP. Add a QSA.",
    });
    expect(fits("dac", end("qsfp+", "qsa"), end("sfp+"))).toBe(true);
  });

  it("needs an access point at one end of a Wi-Fi link", () => {
    const ap = end("wifi", null, "access-point");
    const laptop = end("wifi", null, "tower-pc");
    expect(fits("wireless", ap, laptop)).toBe(true);
    expect(fits("wireless", laptop, laptop)).toBe(false);
    expect(fits("wireless", ap, end("rj45"))).toBe(false);
  });

  it("lets an access point's radio hold many links, and a client's one", () => {
    expect(portCapacity("wifi", "access-point")).toBe(Infinity);
    expect(portCapacity("wifi", "tower-pc")).toBe(1);
    expect(portCapacity("rj45", "access-point")).toBe(1);
  });
});

describe("power", () => {
  it("joins an outlet to an inlet", () => {
    expect(fits("power", end("c13"), end("c14"))).toBe(true);
    expect(fits("power", end("c14"), end("c19"))).toBe(true);
    expect(fits("power", end("nema-5-15"), end("nema-5-15p"))).toBe(true);
  });

  it("refuses two outlets, two inlets, or anything that is not power", () => {
    expect(checkConnection("power", end("c13"), end("c13"))).toEqual({
      ok: false,
      reason: "A power cord joins an outlet to an inlet.",
    });
    expect(fits("power", end("c14"), end("c20"))).toBe(false);
    expect(fits("power", end("c13"), end("rj45"))).toBe(false);
  });

  it("feeds a DC jack or USB-C from a brick", () => {
    expect(fits("dc", end("nema-5-15"), end("dc-barrel"))).toBe(true);
    expect(fits("dc", end("c13"), end("usb-c"))).toBe(true);
    expect(fits("dc", end("usb-a"), end("nema-5-15"))).toBe(false);
    expect(fits("dc", end("dc-barrel"), end("usb-c"))).toBe(false);
  });
});

describe("display and the rest", () => {
  it("treats mini-DP as DisplayPort", () => {
    expect(fits("displayport", end("mini-dp"), end("displayport"))).toBe(true);
  });

  it("needs an adapter to cross from DisplayPort to HDMI", () => {
    expect(checkConnection("hdmi", end("displayport"), end("hdmi"))).toEqual({
      ok: false,
      reason: "DisplayPort can't take HDMI. Add a DP→HDMI adapter.",
    });
    expect(fits("hdmi", end("displayport", "dp-hdmi"), end("hdmi"))).toBe(true);
    expect(adapterThatFixes("vga", "hdmi")).toBe("hdmi-vga");
    expect(adapterThatFixes("cat6", "hdmi")).toBeNull();
  });

  it("rejects an adapter on a port it does not fit", () => {
    expect(fits("hdmi", end("vga", "dp-hdmi"), end("hdmi"))).toBe(false);
  });

  it("keeps a power cord off a display", () => {
    expect(fits("power", end("hdmi"), end("c14"))).toBe(false);
    expect(fits("hdmi", end("hdmi"), end("c13"))).toBe(false);
  });

  it("treats USB-A to USB-C as an ordinary cable", () => {
    expect(fits("usb", end("usb-a"), end("usb-c"))).toBe(true);
    expect(fits("usb", end("usb-c"), end("thunderbolt"))).toBe(true);
  });

  it("runs a console cable from USB to serial only", () => {
    expect(fits("usb-console", end("usb-a"), end("serial-rj45"))).toBe(true);
    expect(fits("usb-console", end("usb-a"), end("usb-c"))).toBe(false);
  });

  it("lists what could join two ports", () => {
    expect(typesBetween(end("c13"), end("c14"))).toEqual(["power"]);
    expect(typesBetween(end("hdmi"), end("hdmi"))).toEqual(["hdmi"]);
  });
});

describe("tunnels", () => {
  const firewall = end("tunnel", null, "firewall");
  const server = end("tunnel", null, "server");
  const vps = end("tunnel", null, "cloud-instance");
  const vpn = end("tunnel", null, "cloud-network");

  it("runs from the room to the cloud, and between clouds", () => {
    expect(fits("tunnel", firewall, vps)).toBe(true);
    expect(fits("tunnel", vps, firewall)).toBe(true);
    expect(fits("tunnel", vps, vpn)).toBe(true);
  });

  it("needs a cloud service at one end", () => {
    expect(checkConnection("tunnel", server, firewall)).toEqual({
      ok: false,
      reason: "A tunnel needs a cloud service at one end.",
    });
  });

  it("gives a cloud service no port but a tunnel", () => {
    expect(portKindFits("tunnel", "cloud-storage")).toBe(true);
    expect(portKindFits("rj45", "cloud-instance")).toBe(false);
    expect(portKindFits("tunnel", "server")).toBe(true);
    expect(portKindFits("rj45", "server")).toBe(true);
    expect(checkConnection("cat6", end("rj45"), end("rj45", null, "cloud-instance"))).toEqual({
      ok: false,
      reason: "A cloud service only takes a tunnel.",
    });
  });

  it("lets one endpoint hold any number of tunnels", () => {
    expect(portCapacity("tunnel", "firewall")).toBe(Infinity);
    expect(portCapacity("tunnel", "cloud-network")).toBe(Infinity);
  });

  it("is drawn as a link, not a cable", () => {
    expect(hasJack("tunnel")).toBe(false);
    expect(hasJack("wifi")).toBe(false);
    expect(hasJack("rj45")).toBe(true);
    expect(dashArray("tunnel")).toBe("6 3");
    expect(dashArray("wireless")).toBe("1.5 3");
    expect(dashArray("cat6")).toBeUndefined();
  });

  it("records the protocol and nothing else", () => {
    expect(detailsFor("tunnel", { protocol: "wireguard", shielding: "utp" })).toEqual({
      protocol: "wireguard",
    });
    expect(describeDetails("tunnel", { protocol: "cloudflare" })).toBe("Cloudflare Tunnel");
  });
});

describe("details", () => {
  it("keeps only what the type uses", () => {
    expect(detailsFor("cat6", { shielding: "sftp", strands: "duplex" })).toEqual({
      shielding: "sftp",
    });
    expect(detailsFor("hdmi", { version: "9.9" })).toEqual({});
    expect(describeDetails("wireless", { band: "5", wifiStandard: "6" })).toBe(
      "5 GHz · Wi-Fi 6",
    );
    expect(describeDetails("dc", { wattage: 65 })).toBe("65 W");
  });
});

describe("nextLabel", () => {
  it("counts on, keeping the padding", () => {
    expect(nextLabel("R1-09")).toBe("R1-10");
    expect(nextLabel("7")).toBe("8");
    expect(nextLabel("Uplink 2")).toBe("Uplink 3");
  });

  it("numbers a label that has none, and leaves an empty one alone", () => {
    expect(nextLabel("Uplink")).toBe("Uplink 2");
    expect(nextLabel("")).toBe("");
  });
});

describe("the demo lab", () => {
  const { lab } = buildDemoLab();
  const typeOf = new Map(lab.devices.map((d) => [d.id, d.typeSlug]));
  const portOf = new Map(lab.ports.map((p) => [p.id, p]));
  const endOf = (portId: string, adapter: string | null | undefined): CableEnd => {
    const port = portOf.get(portId)!;
    return { kind: port.kind, deviceTypeSlug: typeOf.get(port.deviceId)!, adapter };
  };

  it("breaks none of its own rules", () => {
    for (const c of lab.cables) {
      const verdict = checkConnection(c.medium, endOf(c.aPortId, c.aAdapter), endOf(c.bPortId, c.bAdapter));
      expect(verdict, `${c.id}: ${c.aPortId} → ${c.bPortId}`).toEqual({ ok: true });
    }
  });

  it("never puts more in a port than it can hold", () => {
    const used = new Map<string, number>();
    for (const c of lab.cables) {
      for (const id of [c.aPortId, c.bPortId]) used.set(id, (used.get(id) ?? 0) + 1);
    }
    for (const [id, count] of used) {
      const port = portOf.get(id)!;
      expect(count, port.label).toBeLessThanOrEqual(
        portCapacity(port.kind, typeOf.get(port.deviceId)!),
      );
    }
  });
});
