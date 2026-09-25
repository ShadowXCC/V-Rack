import { describe, expect, it } from "vitest";
import { floorBlocks, LOOSE_BLOCK_ID, LOOSE_LAST } from "@/lib/lab/floor";
import { labContentSchema } from "@/lib/lab/labFile";
import { labFromContent } from "@/lib/lab/hydrate";
import { DEFAULT_PUBLIC_POLICY } from "@/lib/lab/policy";
import type { Lab, LabSettings } from "@/lib/lab/types";

/**
 * The sequence the floor is drawn in.
 *
 * Worth testing without a browser because it is the one answer the viewer and
 * the config tool both read: if they disagreed, the arranger would be setting
 * an order the public page does not draw. The cases that matter are the two
 * things that are not simply a rack — a lid, which has no position of its own,
 * and the loose bucket, which has no row to keep one in.
 */

function settingsWith(looseSortOrder: number): LabSettings {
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
    looseSortOrder,
    setupComplete: true,
    demoSeeded: false,
  };
}

interface Fixture {
  racks?: {
    id: string;
    name: string;
    sortOrder: number;
    sitsOnRackId?: string | null;
    formFactor?: string;
  }[];
  devices?: { id: string; rackId: string | null; name: string }[];
  looseSortOrder?: number;
}

function labOf(fixture: Fixture): Lab {
  const content = labContentSchema.parse({
    racks: fixture.racks ?? [],
    devices: (fixture.devices ?? []).map((d) => ({
      ...d,
      specs: { kind: "generic" },
    })),
  });
  return labFromContent(
    content,
    settingsWith(fixture.looseSortOrder ?? LOOSE_LAST),
  );
}

const ids = (lab: Lab) => floorBlocks(lab).map((block) => block.id);

describe("floorBlocks", () => {
  it("orders containers by the position they carry, not by how they were listed", () => {
    const lab = labOf({
      racks: [
        { id: "c", name: "Third", sortOrder: 2 },
        { id: "a", name: "First", sortOrder: 0 },
        { id: "b", name: "Second", sortOrder: 1 },
      ],
    });

    expect(ids(lab)).toEqual(["a", "b", "c"]);
  });

  it("leaves a rack's lid out, because it is drawn on the rack it sits on", () => {
    const lab = labOf({
      racks: [
        { id: "r", name: "Rack", sortOrder: 0 },
        {
          id: "r-top",
          name: "Top of rack",
          sortOrder: 1,
          sitsOnRackId: "r",
          formFactor: "rack-top",
        },
        { id: "desk", name: "Desk", sortOrder: 2, formFactor: "desk" },
      ],
    });

    expect(ids(lab)).toEqual(["r", "desk"]);
  });

  it("puts the loose bucket where its position says, not always last", () => {
    const lab = labOf({
      racks: [
        { id: "a", name: "First", sortOrder: 0 },
        { id: "b", name: "Second", sortOrder: 2 },
      ],
      devices: [{ id: "d", rackId: null, name: "Workstation" }],
      looseSortOrder: 1,
    });

    expect(ids(lab)).toEqual(["a", LOOSE_BLOCK_ID, "b"]);
  });

  it("keeps the loose bucket last while nobody has moved it", () => {
    // The default sentinel is the whole of the upgrade path: a lab that has
    // never been arranged has to look exactly as it did before the column
    // existed, which means after every rack.
    const lab = labOf({
      racks: [
        { id: "a", name: "First", sortOrder: 0 },
        { id: "b", name: "Second", sortOrder: 1 },
      ],
      devices: [{ id: "d", rackId: null, name: "Workstation" }],
    });

    expect(ids(lab)).toEqual(["a", "b", LOOSE_BLOCK_ID]);
  });

  it("omits the loose bucket entirely when nothing is in it", () => {
    // The viewer draws nothing for an empty bucket, so offering it a row in
    // the arranger would be offering a position for something invisible.
    const lab = labOf({
      racks: [{ id: "a", name: "First", sortOrder: 0 }],
      looseSortOrder: 0,
    });

    expect(ids(lab)).toEqual(["a"]);
  });

  it("is stable when two racks somehow share a position", () => {
    // Racks could collide before `saveRack` counted from the maximum rather
    // than the row count. The order has to stay put between renders rather
    // than depending on the sort's internals.
    const lab = labOf({
      racks: [
        { id: "a", name: "A", sortOrder: 0 },
        { id: "b", name: "B", sortOrder: 0 },
        { id: "c", name: "C", sortOrder: 0 },
      ],
    });

    expect(ids(lab)).toEqual(["a", "b", "c"]);
  });
});
