import { describe, expect, it } from "vitest";
import { publicLab, sensitiveValues } from "@/lib/lab/serializePublic";
import { labFromContent } from "@/lib/lab/hydrate";
import { DEFAULT_PUBLIC_POLICY, publicPolicySchema } from "@/lib/lab/policy";
import { buildDemoLab } from "@/lib/demo/demoLab";
import { labContentSchema } from "@/lib/lab/labFile";
import type { LabSettings } from "@/lib/lab/types";

function settingsWith(overrides: Partial<LabSettings> = {}): LabSettings {
  return {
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
    energyCostPerKwh: 0.15,
    currency: "USD",
    setupComplete: true,
    demoSeeded: false,
    ...overrides,
  };
}

const demo = labContentSchema.parse(buildDemoLab().lab);

describe("public masking", () => {
  it("removes every value the policy hides from the serialised payload", () => {
    const lab = labFromContent(demo, settingsWith());
    const secrets = sensitiveValues(lab);
    expect(secrets.length).toBeGreaterThan(0);

    // The real assertion: nothing sensitive survives anywhere in the object
    // that gets sent to a browser, at any depth.
    const payload = JSON.stringify(publicLab(lab));
    for (const secret of secrets) {
      expect(payload).not.toContain(secret);
    }
  });

  it("shows a value once its toggle is turned off", () => {
    const shown = labFromContent(
      demo,
      settingsWith({
        publicPolicy: publicPolicySchema.parse({ hideSerials: false }),
      }),
    );
    const payload = JSON.stringify(publicLab(shown));
    expect(payload).toContain("DELL-7XK2M93");
  });

  it("hides serials by default", () => {
    const lab = labFromContent(demo, settingsWith());
    expect(JSON.stringify(publicLab(lab))).not.toContain("DELL-7XK2M93");
  });

  it("drops a private device and every cable that ends on it", () => {
    const content = structuredClone(demo);
    const target = content.devices.find((d) => d.id === "d-r730")!;
    target.isPublic = false;

    const lab = labFromContent(content, settingsWith());
    const masked = publicLab(lab);

    const names = JSON.stringify(masked);
    expect(names).not.toContain(target.name);

    // No cable may terminate on something that is no longer visible, or the
    // public drawing would show a line going nowhere.
    for (const cable of masked.cables) {
      expect(cable.a.deviceId).not.toBe("d-r730");
      expect(cable.b.deviceId).not.toBe("d-r730");
    }
  });

  it("drops a private board attached to a public host", () => {
    // The children filter is otherwise only exercised one level down, where a
    // shelf holds its devices. A HAT sits a level below that.
    const content = structuredClone(demo);
    const hat = content.devices.find((d) => d.id === "d-pi-hat")!;
    hat.isPublic = false;

    const masked = publicLab(labFromContent(content, settingsWith()));
    const payload = JSON.stringify(masked);

    expect(payload).not.toContain(hat.name);
    // The Pi carrying it is public and has to survive.
    expect(payload).toContain("pi-dns");
  });

  it("hides a whole rack's contents when the rack is private", () => {
    const content = structuredClone(demo);
    content.racks.find((r) => r.id === "r-main")!.isPublic = false;

    const masked = publicLab(labFromContent(content, settingsWith()));
    expect(masked.racks.find((r) => r.id === "r-main")).toBeUndefined();
    expect(JSON.stringify(masked)).not.toContain("Core switch");
  });

  it("keeps hostnames, which are shown by default", () => {
    const lab = labFromContent(demo, settingsWith());
    expect(JSON.stringify(publicLab(lab))).toContain("pve-01");
  });

  it("strips a cloud service's monthly bill when costs are hidden", () => {
    const masked = publicLab(labFromContent(demo, settingsWith()));
    const vps = masked.racks
      .flatMap((r) => r.devices)
      .find((d) => d.id === "d-vps");
    if (vps && vps.specs.kind === "cloud") {
      expect(vps.specs.monthlyCostCents).toBeUndefined();
    }
  });
});
