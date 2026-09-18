import { describe, expect, it } from "vitest";
import { buildDemoLab, } from "@/lib/demo/demoLab";
import { parseLabFile, serializeLab, labContentSchema } from "@/lib/lab/labFile";
import { labFromContent } from "@/lib/lab/hydrate";
import { DEFAULT_PUBLIC_POLICY } from "@/lib/lab/policy";
import { diffLabs } from "@/lib/lab/diff";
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
  energyCostPerKwh: 0.15,
  currency: "USD",
  setupComplete: true,
  demoSeeded: false,
};

describe("lab file", () => {
  it("validates the bundled demo lab", () => {
    const result = parseLabFile(buildDemoLab());
    expect(result.ok).toBe(true);
    expect(result.file!.lab.devices.length).toBeGreaterThan(10);
  });

  it("survives a serialise / parse round trip without losing devices", () => {
    const original = labContentSchema.parse(buildDemoLab().lab);
    const lab = labFromContent(original, settings);
    const round = serializeLab(lab);

    const parsed = parseLabFile(round);
    expect(parsed.ok).toBe(true);
    expect(parsed.file!.lab.devices).toHaveLength(original.devices.length);
    expect(parsed.file!.lab.cables).toHaveLength(original.cables.length);
    expect(parsed.file!.lab.ports).toHaveLength(original.ports.length);
    expect(parsed.file!.lab.workloads).toHaveLength(original.workloads.length);
  });

  it("rejects a file whose cable points at a port that is not in it", () => {
    const file = buildDemoLab();
    file.lab.cables.push({
      id: "bogus",
      aPortId: "does-not-exist",
      bPortId: "also-missing",
      medium: "cat6",
      label: "",
      notes: "",
      isPublic: true,
    });

    const result = parseLabFile(file);
    expect(result.ok).toBe(false);
    expect(result.issues?.join(" ")).toContain("cable");
  });

  it("rejects something that is not a lab file at all", () => {
    expect(parseLabFile({ hello: "world" }).ok).toBe(false);
    expect(parseLabFile(null).ok).toBe(false);
  });
});

describe("era diff", () => {
  const base = labContentSchema.parse(buildDemoLab().lab);

  it("reports nothing when nothing changed", () => {
    expect(diffLabs(base, structuredClone(base)).empty).toBe(true);
  });

  it("reports an added device", () => {
    const next = structuredClone(base);
    next.devices.push({ ...next.devices[0]!, id: "new-one", name: "New server" });

    const diff = diffLabs(base, next);
    expect(diff.summary.devicesAdded).toBe(1);
    expect(diff.devices.find((d) => d.name === "New server")?.kind).toBe("added");
  });

  it("reports a removed device", () => {
    const next = structuredClone(base);
    const removed = next.devices.pop()!;
    const diff = diffLabs(base, next);
    expect(diff.summary.devicesRemoved).toBe(1);
    expect(diff.devices.some((d) => d.name === removed.name)).toBe(true);
  });

  it("reports a field change with both values", () => {
    const next = structuredClone(base);
    next.devices[0]!.hostname = "renamed-host";

    const diff = diffLabs(base, next);
    const change = diff.devices.find((d) => d.kind === "changed");
    expect(change).toBeDefined();
    expect(change!.fields.some((f) => f.to === "renamed-host")).toBe(true);
  });

  it("treats a device re-created with a new id but the same name as unchanged", () => {
    const next = structuredClone(base);
    next.devices[0]!.id = "regenerated-id";

    const diff = diffLabs(base, next);
    expect(diff.summary.devicesAdded).toBe(0);
    expect(diff.summary.devicesRemoved).toBe(0);
  });

  it("treats everything as added when there is no previous era", () => {
    const diff = diffLabs(null, base);
    expect(diff.summary.devicesAdded).toBe(base.devices.length);
  });
});
