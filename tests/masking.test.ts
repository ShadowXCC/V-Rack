import { describe, expect, it } from "vitest";
import {
  publicContent,
  publicLab,
  sensitiveValues,
} from "@/lib/lab/serializePublic";
import { diffLabs } from "@/lib/lab/diff";
import { computeStats } from "@/lib/lab/stats";
import { labFromContent } from "@/lib/lab/hydrate";
import { LOOSE_LAST } from "@/lib/lab/floor";
import {
  DEFAULT_PUBLIC_POLICY,
  publicPolicySchema,
  type PublicPolicy,
} from "@/lib/lab/policy";
import { buildDemoLab } from "@/lib/demo/demoLab";
import { labContentSchema, type LabContent } from "@/lib/lab/labFile";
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

  it("hides hostnames by default", () => {
    const lab = labFromContent(demo, settingsWith());
    expect(JSON.stringify(publicLab(lab))).not.toContain("pve-01");
  });

  it("shows hostnames once the toggle is off", () => {
    const lab = labFromContent(
      demo,
      settingsWith({
        publicPolicy: publicPolicySchema.parse({ hideHostnames: false }),
      }),
    );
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

    // Hidden by default, like everything else, until the hoster opts in.
    expect(pve({}).version).toBe("");
    expect(pve({ hideFirmwareVersions: false }).version).toBe("8.3");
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

/**
 * The timeline compares two stored snapshots, which are `LabContent` rather
 * than a `Lab` — so it cannot call `publicLab` directly and once did not mask
 * at all. These cover the round trip that fixed that, because the assertions
 * above all pass with the leak in place.
 */
describe("timeline diff masking", () => {
  const privately = (change: (d: LabContent["devices"][number]) => void) => {
    const content = structuredClone(demo);
    const target = content.devices.find((d) => d.id === "d-r730")!;
    target.isPublic = false;
    change(target);
    return { content, target };
  };

  it("never names a private device in a diff", () => {
    const before = privately(() => {}).content;
    const { content: after, target } = privately((d) => {
      d.hostname = "secret-host-01";
      d.status = "retired";
    });
    const settings = settingsWith();

    const masked = diffLabs(
      publicContent(before, settings),
      publicContent(after, settings),
    );
    expect(JSON.stringify(masked)).not.toContain(target.name);
    expect(JSON.stringify(masked)).not.toContain("secret-host-01");

    // Proof the assertion bites: the raw diff, which is what the page used to
    // render, gives both away.
    const raw = JSON.stringify(diffLabs(before, after));
    expect(raw).toContain(target.name);
    expect(raw).toContain("secret-host-01");
  });

  it("does not report a hostname change while hostnames are hidden", () => {
    const before = structuredClone(demo);
    const after = structuredClone(demo);
    after.devices.find((d) => d.id === "d-r630")!.hostname = "renamed-02";

    const settings = settingsWith({
      publicPolicy: publicPolicySchema.parse({ hideHostnames: true }),
    });

    const masked = diffLabs(
      publicContent(before, settings),
      publicContent(after, settings),
    );
    // Both sides redact to the same empty value, so there is no row to print.
    expect(JSON.stringify(masked)).not.toContain("renamed-02");
    expect(diffLabs(before, after).summary.devicesChanged).toBeGreaterThan(0);
  });

  it("counts only the devices a visitor can see", () => {
    const settings = settingsWith();
    const { content } = privately(() => {});

    expect(publicContent(content, settings).devices.length).toBe(
      publicContent(demo, settings).devices.length - 1,
    );
  });

  it("keeps a public change visible", () => {
    const before = structuredClone(demo);
    const after = structuredClone(demo);
    after.devices.find((d) => d.id === "d-r630")!.name = "Renamed server";

    const settings = settingsWith();
    const masked = diffLabs(
      publicContent(before, settings),
      publicContent(after, settings),
    );

    expect(masked.summary.devicesChanged).toBe(1);
    expect(JSON.stringify(masked)).toContain("Renamed server");
  });
});

/**
 * The internet connections, which can now be authored rather than only imported.
 *
 * Their speeds are public; the provider and the monthly bill follow the policy,
 * and the stats roll-up has to respect that too — a total is a leak if the
 * figures behind it are hidden.
 */
describe("wan links", () => {
  const raw = labFromContent(demo, settingsWith());

  it("totals the monthly cost for the hoster", () => {
    // Masking off, which is what the config tool sees.
    const stats = computeStats(raw);
    expect(stats.wanMonthlyCents).toBe(6000);
  });

  it("withholds the total from a visitor while costs are hidden", () => {
    const stats = computeStats(publicLab(raw));
    expect(stats.wanMonthlyCents).toBeNull();
  });

  it("gives the total back once costs are shown", () => {
    const shown = labFromContent(
      demo,
      settingsWith({
        publicPolicy: publicPolicySchema.parse({ hideCosts: false }),
      }),
    );
    expect(computeStats(publicLab(shown)).wanMonthlyCents).toBe(6000);
  });

  it("still reports the speeds, which are not secret", () => {
    const stats = computeStats(publicLab(raw));
    expect(stats.wanDownMbps).toBeGreaterThan(0);
  });

  it("redacts the provider by default but keeps the link", () => {
    const masked = publicLab(raw);
    expect(masked.wanLinks).toHaveLength(1);
    expect(masked.wanLinks[0]!.provider).toBe("");
    expect(masked.wanLinks[0]!.name).toBe("Fibre");
  });
});
