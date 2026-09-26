import {
  checkPlacement,
  claimFor,
  placementCells,
  shelfClearance,
  type OccupancyMap,
} from "@/lib/editor/occupancy";
import { asWidthFraction } from "@/lib/specs/deviceTypes";
import { inferredMountWidth } from "@/lib/specs/mountWidth";
import type { LabContent } from "./labFile";

/**
 * Finds devices in a lab file whose rack position collides with another.
 *
 * A file can predate the placement rules, or have been edited by hand, and a
 * failed restore would be far worse than an imperfect one — so an offender
 * loses its position rather than the whole import. It still arrives, still
 * keeps its ports and specs, and the caller reports how many need re-mounting.
 */
export function unplaceableDevices(content: LabContent): Set<string> {
  const byRack = new Map<string, LabContent["devices"]>();
  for (const device of content.devices) {
    if (!device.rackId) continue;
    const list = byRack.get(device.rackId) ?? [];
    list.push(device);
    byRack.set(device.rackId, list);
  }

  const unplaceable = new Set<string>();
  for (const [rackId, list] of byRack) {
    const rack = content.racks.find((r) => r.id === rackId);
    if (!rack) continue;

    const placements = list.map((device) => ({
      id: device.id,
      typeSlug: device.typeSlug,
      mountStyle: device.mountStyle,
      parentDeviceId: device.parentDeviceId ?? null,
      uStart: device.uStart ?? null,
      uHeight: device.uHeight,
      widthFraction: asWidthFraction(device.widthFraction),
      mountWidth: device.mountWidth ?? inferredMountWidth(device),
      face: device.face,
      // Whether a shelf shares its unit changes how much it claims.
      specs: device.specs,
    }));

    // Worked out across the whole rack before the replay starts. A file lists
    // devices in whatever order it likes, so a shelf is routinely read before
    // the Pi standing on it — and a shelf whose clearance was still unknown
    // would claim one unit here and two once loaded, letting a collision
    // through the very check that exists to catch it.
    const clearance = shelfClearance(placements);

    // Built up one device at a time so the first device to claim a unit keeps
    // it and only the later arrival is unmounted.
    const occupancy: OccupancyMap = new Map();
    for (const placement of placements) {
      const claim = claimFor(rack, placement, clearance.get(placement.id) ?? 0);
      if (!claim) continue;

      const result = checkPlacement(rack, occupancy, {
        ...claim,
        deviceId: placement.id,
      });
      if (!result.ok) {
        unplaceable.add(placement.id);
        continue;
      }
      // The claim, not the plate: whatever this device is holding open stays
      // held open against the devices read after it.
      for (const cell of placementCells(claim)) {
        occupancy.set(cell, placement.id);
      }
    }
  }
  return unplaceable;
}
