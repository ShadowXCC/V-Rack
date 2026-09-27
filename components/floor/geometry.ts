import { MM_PER_U, rackFormFactor } from "@/lib/specs/rackTypes";
import type { LabRack } from "@/lib/lab/types";

/**
 * Rack geometry in pixels.
 *
 * Everything derives from one number — the height of a rack unit in pixels —
 * so zooming is a single CSS variable change and the drawing stays in true
 * proportion. A 42U 19" rack really is about four times taller than it is wide,
 * and it looks it.
 */

export interface RackGeometry {
  /** Inner mounting area width. */
  bodyWidthPx: number;
  /** Width of one rail. */
  railWidthPx: number;
  /** Full outside width including both rails. */
  totalWidthPx: number;
  /** Height of the mounting area. */
  bodyHeightPx: number;
  uPx: number;
}

export const DEFAULT_U_PX = 26;
export const MIN_U_PX = 10;
export const MAX_U_PX = 56;

export function rackGeometry(rack: LabRack, uPx: number): RackGeometry {
  const form = rackFormFactor(rack.formFactor);

  const mountingMm = rack.widthMm ?? form.mountingWidthMm ?? 450.85;
  const bodyWidthPx = (mountingMm / MM_PER_U) * uPx;

  // Rails are drawn at a fixed fraction of a U so they thin out sensibly as the
  // floor zooms out instead of swamping a small rack.
  const railWidthPx = Math.max(6, uPx * 0.42);

  return {
    bodyWidthPx,
    railWidthPx,
    totalWidthPx: bodyWidthPx + railWidthPx * 2,
    bodyHeightPx: rack.uHeight * uPx,
    uPx,
  };
}

/**
 * Width of a surface-layout rack (a table, the floor) in pixels.
 *
 * Takes only the two fields it reads, so somewhere that is not a row — the
 * bucket of devices in no container at all — can still be drawn as a surface.
 */
export function surfaceWidthPx(
  rack: Pick<LabRack, "formFactor" | "widthMm">,
  uPx: number,
): number {
  const form = rackFormFactor(rack.formFactor);
  const mm = rack.widthMm ?? form.outerWidthMm ?? 1200;
  return (mm / MM_PER_U) * uPx;
}

export interface SurfaceTileSize {
  width: number;
  height: number;
  /** Drawn standing up rather than lying flat. */
  tall: boolean;
}

/**
 * How big something standing on a surface is drawn.
 *
 * Towers are drawn tall, small boxes wide and flat — enough of a silhouette
 * difference to tell a Pi from a full tower at a glance. Nothing on a surface
 * records a size of its own, so the type is the only thing there is to go on.
 *
 * Shared by the viewer and the editor deliberately. The editor decides where a
 * drop lands by measuring the tiles, and draws the insertion bar from these
 * numbers; if the two pictures were allowed to drift, the arrangement someone
 * made would not be the arrangement they got.
 */
export function surfaceTileSize(typeSlug: string, uPx: number): SurfaceTileSize {
  const tall =
    typeSlug === "tower-pc" ||
    typeSlug === "tower-server" ||
    typeSlug === "tower-nas";
  return {
    tall,
    width: tall ? uPx * 2 : uPx * 3.2,
    height: tall ? uPx * 4 : uPx * 1.4,
  };
}

export function clampZoom(uPx: number): number {
  return Math.min(MAX_U_PX, Math.max(MIN_U_PX, uPx));
}

/** Detail in faceplates is dropped below this, where it stops being legible. */
export function isCompact(uPx: number): boolean {
  return uPx < 16;
}
