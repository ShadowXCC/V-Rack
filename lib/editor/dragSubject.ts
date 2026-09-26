import type { CatalogModel } from "@/lib/catalog/schema";
import type { DeviceFace, WidthFraction } from "@/lib/specs/deviceTypes";
import { asWidthFraction, deviceType } from "@/lib/specs/deviceTypes";
import {
  asMountWidth,
  rackMountWidth,
  type MountWidth,
} from "@/lib/specs/mountWidth";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { shelfClearance } from "./occupancy";

/**
 * What a drag is carrying.
 *
 * A drag used to be able to assume it held a `LabDevice`, because the only
 * thing you could drag was something already bolted into the rack. Dragging a
 * catalogue entry onto the rails means the subject may have no row yet — so the
 * gesture works against the few measurements placement actually depends on,
 * whether they came from a device or from a catalogue model.
 */
export interface DragSubject {
  /** Null for something that is not in the rack yet. */
  id: string | null;
  name: string;
  typeSlug: string;
  uHeight: number;
  /**
   * Units a loaded shelf reserves above its plate for what stands on it.
   *
   * Moving the shelf moves its contents with it, so the preview has to check
   * the whole claim — checking the plate alone promised drops `moveDevice`
   * then refused. 0 for anything else.
   */
  clearance: number;
  widthFraction: WidthFraction;
  mountWidth: MountWidth;
  /**
   * The face it is mounted on, or null when that is still to be decided.
   *
   * A device already in the rack has one and keeps it. A new one does not: the
   * server picks the face from what the unit has free, so the preview asks
   * `addFaceAt` the same question rather than guessing.
   */
  face: DeviceFace | null;
  /** The catalogue entry to create on drop, or null for an existing device. */
  model: CatalogModel | null;
  /** Null for a catalogue entry, which has no type tile to fall back on. */
  device: LabDevice | null;
}

/** A device already in the rack, picked up to be moved. */
export function subjectFromDevice(device: LabDevice): DragSubject {
  return {
    id: device.id,
    name: device.name,
    typeSlug: device.typeSlug,
    uHeight: device.uHeight,
    clearance: shelfClearance([device]).get(device.id) ?? 0,
    widthFraction: asWidthFraction(device.widthFraction),
    mountWidth: asMountWidth(device.mountWidth),
    face: device.face,
    model: null,
    device,
  };
}

/**
 * A catalogue entry, or a bare type tile, picked up from the palette.
 *
 * Every figure here has to match what `addDeviceFromCatalog` will compute from
 * the same model, or the preview promises a placement the save then refuses.
 * The two are kept honest by `tests/dragSubject.test.ts`.
 */
export function subjectFromCatalog(
  model: CatalogModel | null,
  typeSlug: string,
  rack: Pick<LabRack, "formFactor">,
): DragSubject {
  const type = deviceType(model?.typeSlug ?? typeSlug);

  return {
    id: null,
    name: model?.model ?? type.label,
    typeSlug: type.slug,
    // Catalogue entries for anything that does not bolt to rails record a
    // height of 0, and `??` does not fall through on 0 — so reading it that way
    // would preview every Pi as claiming nothing. The server has the same
    // guard, deliberately spelt the same way.
    uHeight: (model?.uHeight ?? 0) > 0 ? model!.uHeight : type.defaultUHeight,
    // Nothing is standing on something that does not exist yet.
    clearance: 0,
    widthFraction: asWidthFraction(model?.widthFraction ?? "full"),
    // A catalogue model knows what it is. A bare type tile does not, so it
    // becomes whatever the rack takes — dragging a "Switch" onto a 10" rack
    // means a 10" switch, not a 19" one that cannot go in.
    mountWidth: model?.mountWidth ?? rackMountWidth(rack.formFactor) ?? "any",
    face: null,
    model,
    device: null,
  };
}
