import { describe, expect, it } from "vitest";
import { buildDemoLab } from "@/lib/demo/demoLab";
import { labContentSchema } from "@/lib/lab/labFile";
import type { LabContent } from "@/lib/lab/labFile";
import { unplaceableDevices } from "@/lib/lab/unplaceable";

function content(): LabContent {
  return labContentSchema.parse(buildDemoLab().lab);
}

describe("devices a lab file cannot place", () => {
  // The demo lab is seeded through the same import path a restore takes, so
  // this is also what catches a catalogue entry that is too wide for the rack
  // the demo puts it in — the CRS309 in the 10" desk rack being the one that
  // would go first.
  it("seeds the demo lab with nothing unplaced", () => {
    expect([...unplaceableDevices(content())]).toEqual([]);
  });

  it("unmounts the later of two devices claiming the same unit", () => {
    const lab = content();
    const mounted = lab.devices.find(
      (d) => d.mountStyle === "rackmount" && d.uStart != null,
    )!;
    const clash = {
      ...mounted,
      id: "clash",
      name: "Clash",
      widthFraction: "full",
      face: "both" as const,
    };

    const unplaceable = unplaceableDevices({
      ...lab,
      devices: [...lab.devices, clash],
    });
    expect(unplaceable.has("clash")).toBe(true);
    expect(unplaceable.has(mounted.id)).toBe(false);
  });

  // Nothing is grandfathered: a file that mounts 19" gear on 10" rails is
  // describing something that cannot exist, so the device still arrives —
  // with its ports and specs — but without the position it could not have had.
  it("unmounts a device too wide for the rack it is in", () => {
    const lab = content();
    const rack = lab.racks.find((r) => r.formFactor === "10in")!;
    const desk = lab.devices.find(
      (d) => d.rackId === rack.id && d.mountStyle === "rackmount" && d.uStart != null,
    )!;

    const widened = lab.devices.map((d) =>
      d.id === desk.id ? { ...d, mountWidth: "19in" as const } : d,
    );
    expect(unplaceableDevices({ ...lab, devices: widened }).has(desk.id)).toBe(true);

    // And the same device is fine once it says what it really is.
    expect(unplaceableDevices(lab).has(desk.id)).toBe(false);
  });
});
