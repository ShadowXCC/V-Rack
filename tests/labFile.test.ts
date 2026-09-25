import { describe, expect, it } from "vitest";
import { buildDemoLab, } from "@/lib/demo/demoLab";
import {
  orderByHost,
  parseLabFile,
  serializeLab,
  labContentSchema,
} from "@/lib/lab/labFile";
import { labFromContent } from "@/lib/lab/hydrate";
import { LOOSE_LAST } from "@/lib/lab/floor";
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
  topologyExportEnabled: true,
  publicPolicy: DEFAULT_PUBLIC_POLICY,
  energyCostPerKwh: 0.15,
  currency: "USD",
  looseSortOrder: LOOSE_LAST,
  setupComplete: true,
  demoSeeded: false,
};

describe("lab file", () => {
  it("validates the bundled demo lab", () => {
    const result = parseLabFile(buildDemoLab());
    expect(result.ok).toBe(true);
    expect(result.file!.lab.devices.length).toBeGreaterThan(10);
  });

  it("rebuilds a three-level hosting chain through a round trip", () => {
    // shelf > pi > HAT. The demo lab carries this arrangement precisely so
    // the restore path exercises it, rather than only a single level.
    const original = labContentSchema.parse(buildDemoLab().lab);
    const lab = labFromContent(original, settings);
    const parsed = parseLabFile(serializeLab(lab));
    expect(parsed.ok).toBe(true);

    const rebuilt = labFromContent(
      labContentSchema.parse(parsed.file!.lab),
      settings,
    );
    const rack = rebuilt.racks.find((r) => r.id === "r-main")!;
    const shelf = rack.devices.find((d) => d.id === "d-shelf")!;
    const pi = shelf.children.find((d) => d.id === "d-pi-1")!;

    expect(pi.children.map((c) => c.id)).toContain("d-pi-hat");
    expect(pi.children[0]!.mountStyle).toBe("attached");
    // Nothing in the chain claims a unit except the shelf itself.
    expect(pi.uStart).toBeNull();
    expect(pi.children[0]!.uStart).toBeNull();
  });

  it("inserts a host before anything it carries, however the file is ordered", () => {
    // There is no foreign key on parent_device_id, so a child written first
    // succeeds silently rather than erroring — which is exactly why the order
    // needs asserting rather than trusting.
    const reversed = [
      { id: "hat", parentDeviceId: "pi" },
      { id: "pi", parentDeviceId: "shelf" },
      { id: "shelf", parentDeviceId: null },
      { id: "loose", parentDeviceId: null },
    ];
    const order = orderByHost(reversed).map((d) => d.id);

    expect(order.indexOf("shelf")).toBeLessThan(order.indexOf("pi"));
    expect(order.indexOf("pi")).toBeLessThan(order.indexOf("hat"));
    expect(order).toHaveLength(reversed.length);
  });

  it("drops no device when the ordering meets a ring", () => {
    const ring = [
      { id: "a", parentDeviceId: "b" },
      { id: "b", parentDeviceId: "a" },
      { id: "c", parentDeviceId: null },
    ];
    expect(orderByHost(ring).map((d) => d.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("rejects an imported file whose hosts form a ring", () => {
    // Every device in a ring is unreachable from any root, so importing one
    // would drop the hardware silently instead of failing.
    const file = buildDemoLab();
    const devices = file.lab.devices as { id: string; parentDeviceId?: string | null }[];
    const a = devices.find((d) => d.id === "d-pi-1")!;
    const b = devices.find((d) => d.id === "d-pi-hat")!;
    a.parentDeviceId = b.id;
    b.parentDeviceId = a.id;

    const result = parseLabFile(file);
    expect(result.ok).toBe(false);
    expect(result.issues!.join(" ")).toMatch(/mounted on itself/);
  });

  it("rejects an imported file whose software stack forms a ring", () => {
    // The same trap one table over: every parent resolves, so the missing-
    // parent check passes, but nothing in the ring is reachable from a root
    // and the whole stack would import into invisibility.
    const file = buildDemoLab();
    const workloads = file.lab.workloads as {
      id: string;
      parentWorkloadId?: string | null;
    }[];
    // Proxmox under the Docker it ultimately hosts.
    workloads.find((w) => w.id === "w-pve")!.parentWorkloadId = "w-docker";

    const result = parseLabFile(file);
    expect(result.ok).toBe(false);
    expect(result.issues!.join(" ")).toMatch(/runs inside itself/);
  });

  it("accepts a stack that merely nests deeply", () => {
    // The guard must not object to the demo's four-level stack, which is the
    // shape it is meant to protect.
    expect(parseLabFile(buildDemoLab()).ok).toBe(true);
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

  it("keeps a device's rack width through a serialise / parse round trip", () => {
    // The one field the compiler cannot protect: an export that forgot to
    // write it would still typecheck, and every device would come back
    // earless with nothing to show for it.
    const original = labContentSchema.parse(buildDemoLab().lab);
    const lab = labFromContent(original, settings);
    const parsed = parseLabFile(serializeLab(lab));

    const desk = parsed.file!.lab.devices.find((d) => d.id === "d-crs309")!;
    expect(desk.mountWidth).toBe("10in");
    expect(
      parsed.file!.lab.devices.every((d) => d.mountWidth != null),
    ).toBe(true);
  });

  it("works out the width of a file written before the field existed", () => {
    const file = buildDemoLab();
    for (const device of file.lab.devices) {
      delete (device as { mountWidth?: unknown }).mountWidth;
    }

    const parsed = parseLabFile(file);
    expect(parsed.ok).toBe(true);

    const lab = labFromContent(labContentSchema.parse(parsed.file!.lab), settings);
    const all = [...lab.racks.flatMap((r) => r.devices), ...lab.looseDevices];

    // A full-width server on rails is 19" gear; a Pi is not, whatever height
    // the row happens to give it.
    const server = all.find((d) => d.typeSlug === "server" && d.uStart != null)!;
    expect(server.mountWidth).toBe("19in");
    expect(all.filter((d) => d.typeSlug === "sbc").every((d) => d.mountWidth === "any")).toBe(
      true,
    );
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

/**
 * Uploaded images in the file format.
 *
 * `serializeLab` used to hardcode `media: []` while the schema described a
 * nine-field media block, so an export named every rack photo's id and carried
 * none of them — and "imports cleanly into another instance" meant arriving with
 * every picture broken.
 */
describe("media in a lab file", () => {
  const lab = labFromContent(labContentSchema.parse(buildDemoLab().lab), settings);

  const entry = {
    id: "Img123456789",
    originalName: "rack.png",
    mimeType: "image/webp",
    width: 800,
    height: 600,
    bytes: 950,
    sha256: "a".repeat(64),
    altText: "The main rack",
    data: Buffer.from("not really a webp").toString("base64"),
  };

  it("carries what it is given, rather than an empty list", () => {
    const file = serializeLab(lab, { media: [entry] });
    expect(file.lab.media).toHaveLength(1);
    expect(file.lab.media[0]!.data).toBe(entry.data);
  });

  it("still exports nothing when there is nothing to export", () => {
    expect(serializeLab(lab).lab.media).toEqual([]);
  });

  it("survives a JSON round trip with its bytes intact", () => {
    const file = serializeLab(lab, { media: [entry] });
    const parsed = parseLabFile(JSON.parse(JSON.stringify(file)));

    expect(parsed.ok).toBe(true);
    const restored = parsed.file!.lab.media[0]!;
    expect(restored.id).toBe(entry.id);
    expect(restored.altText).toBe(entry.altText);
    expect(restored.data).toBe(entry.data);
  });

  it("accepts an entry with no bytes, for an era restored on this disk", () => {
    const { data: _data, ...metadataOnly } = entry;
    const file = serializeLab(lab, { media: [metadataOnly] });
    const parsed = parseLabFile(JSON.parse(JSON.stringify(file)));

    expect(parsed.ok).toBe(true);
    expect(parsed.file!.lab.media[0]!.data).toBeUndefined();
  });
});
