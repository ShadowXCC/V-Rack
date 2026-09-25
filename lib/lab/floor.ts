import type { Lab, LabDevice, LabRack } from "./types";

/**
 * The order the floor stands in.
 *
 * Every container carries its own place in `racks.sort_order`, and the devices
 * that belong to no container carry theirs in `settings.loose_sort_order`. This
 * is where the two are read back as one sequence, so the viewer drawing the
 * floor and the editor rearranging it work from a single answer rather than
 * each deciding for itself what comes after what.
 *
 * Kept free of the database and of React: it takes a `Lab` and returns an
 * array, which is what lets the public page, the config tool and a test all
 * ask the same question.
 */

/**
 * The id standing in for the loose bucket wherever a container id is expected.
 *
 * The bucket is not a row — it is whatever is left over — so it has no id of
 * its own to be referred to by. This literal is already the convention: the
 * config tool reaches it at `/admin/racks/loose`, and `reorderRacks` accepts it
 * in the sequence for the same reason.
 */
export const LOOSE_BLOCK_ID = "loose";

/**
 * The position a lab that has never been arranged puts the loose bucket at.
 *
 * Deliberately far past any real rack index rather than 0. The group has always
 * been drawn after everything else, and an upgrade must not silently move it —
 * so the default has to keep meaning "last" until someone says otherwise.
 * `reorderRacks` overwrites it with a real index the first time it is moved.
 */
export const LOOSE_LAST = 9999;

/** One thing standing on the floor. */
export type FloorBlock =
  | { kind: "rack"; id: string; sortOrder: number; rack: LabRack }
  | { kind: "loose"; id: typeof LOOSE_BLOCK_ID; sortOrder: number; devices: LabDevice[] };

/**
 * Everything on the floor, left to right.
 *
 * Rack lids are left out: a lid is drawn as a band on the rack it belongs to,
 * so it has no position of its own and appearing here would draw it twice.
 *
 * The loose bucket is omitted entirely when nothing is in it, matching
 * `LooseDeviceGroup`, which renders nothing for an empty list — an arranger
 * offering a row you cannot see on the floor would be lying about it.
 */
export function floorBlocks(lab: Lab): FloorBlock[] {
  const blocks: FloorBlock[] = lab.racks
    .filter((rack) => rack.sitsOnRackId == null)
    .map((rack) => ({
      kind: "rack" as const,
      id: rack.id,
      sortOrder: rack.sortOrder,
      rack,
    }));

  if (lab.looseDevices.length > 0) {
    blocks.push({
      kind: "loose",
      id: LOOSE_BLOCK_ID,
      sortOrder: lab.settings.looseSortOrder,
      devices: lab.looseDevices,
    });
  }

  // A stable sort, so racks that somehow share a number keep the order the
  // query returned them in rather than shuffling between renders.
  return blocks.sort((a, b) => a.sortOrder - b.sortOrder);
}
