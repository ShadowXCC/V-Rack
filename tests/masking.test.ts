import { describe, expect, it } from "vitest";
import { publicLab, sensitiveValues } from "@/lib/lab/serializePublic";
import { labFromContent } from "@/lib/lab/hydrate";
import { LOOSE_LAST } from "@/lib/lab/floor";
import {
  DEFAULT_PUBLIC_POLICY,
  publicPolicySchema,
  type PublicPolicy,
} from "@/lib/lab/policy";
import { buildDemoLab } from "@/lib/demo/demoLab";
import { labContentSchema } from "@/lib/lab/labFile";
import {
  flattenDevices,
  flattenWorkloads,
  type LabSettings,
} from "@/lib/lab/types";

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
    topologyExportEnabled: true,
    publicPolicy: DEFAULT_PUBLIC_POLICY,
    energyCostPerKwh: 0.15,
    currency: "USD",
    looseSortOrder: LOOSE_LAST,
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

  it("drops a private workload without taking its public parent", () => {
    const content = structuredClone(demo);
    // Docker, which has Jellyfin and friends nested under it.
    content.workloads.find((w) => w.id === "w-docker")!.isPublic = false;

    const payload = JSON.stringify(
      publicLab(labFromContent(content, settingsWith())),
    );

    expect(payload).not.toContain("Docker");
    // Everything under it goes too: a service is meaningless detached from
    // the runtime it runs in.
    expect(payload).not.toContain("Jellyfin");
    // The VM carrying it is public and has to survive.
    expect(payload).toContain("Ubuntu Server");
  });

  it("redacts a workload's management URL by default", () => {
    const content = structuredClone(demo);
    content.workloads.find((w) => w.id === "w-jellyfin")!.url =
      "https://jellyfin.example.internal";

    const masked = publicLab(labFromContent(content, settingsWith()));
    expect(JSON.stringify(masked)).not.toContain("jellyfin.example.internal");
  });

  it("shows a workload's management URL once the toggle is off", () => {
    const content = structuredClone(demo);
    content.workloads.find((w) => w.id === "w-jellyfin")!.url =
      "https://jellyfin.example.internal";

    const masked = publicLab(
      labFromContent(
        content,
        settingsWith({
          publicPolicy: publicPolicySchema.parse({ hideManagementUrls: false }),
        }),
      ),
    );
    expect(JSON.stringify(masked)).toContain("jellyfin.example.internal");
  });

  it("redacts workload versions when firmware versions are hidden", () => {
    const pve = (policy: Partial<PublicPolicy>) => {
      const masked = publicLab(
        labFromContent(
          demo,
          settingsWith({ publicPolicy: publicPolicySchema.parse(policy) }),
        ),
      );
      return flattenDevices(masked)
        .flatMap((d) => flattenWorkloads(d.workloads))
        .find((w) => w.name === "Proxmox VE")!;
    };

    // Shown by default — the version is half the point of naming the thing.
    expect(pve({}).version).toBe("8.3");
    expect(pve({ hideFirmwareVersions: true }).version).toBe("");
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
