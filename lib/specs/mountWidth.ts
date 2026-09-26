import { deviceType } from "./deviceTypes";
import { RACK_FORM_FACTORS, rackFormFactor } from "./rackTypes";

/**
 * How wide a device is, in rails.
 *
 * A rack has always known its real mounting width — 19" is 450.85mm, 10" is
 * 254mm, a 5" mini rack is 127mm. A device knew nothing of the sort: its only
 * width was `widthFraction`, which says where it sits *across* whatever rack it
 * happens to be in, not how big it is. Nothing compared the two, so a 2U
 * PowerEdge went into a 5" mini rack without a word of complaint.
 *
 * This is the missing half. The slugs deliberately mirror the rack form
 * factors so the millimetres stay in one table and cannot drift.
 */

export const MOUNT_WIDTHS = ["19in", "10in", "5in", "any"] as const;
export type MountWidth = (typeof MOUNT_WIDTHS)[number];

export const MOUNT_WIDTH_LABELS: Record<MountWidth, string> = {
  "19in": '19" rack ears',
  "10in": '10" rack ears',
  "5in": '5" rack ears',
  any: "Any width",
};

/** Narrows a mounting width read back from the database or a lab file. */
export function asMountWidth(value: string | null | undefined): MountWidth {
  return (MOUNT_WIDTHS as readonly string[]).includes(value ?? "")
    ? (value as MountWidth)
    : "any";
}

/**
 * Rail-to-rail millimetres, or null for gear that imposes no width at all —
 * something with no ears, or a blanking panel sold in every size.
 */
export function mountWidthMm(width: MountWidth): number | null {
  return width === "any" ? null : RACK_FORM_FACTORS[width].mountingWidthMm;
}

/**
 * The widest class of gear a rack can take, or null when it has no rails to
 * argue about — a table, the floor, the cloud.
 *
 * Read from the form factor's real mounting width rather than its slug, so a
 * LackRack lands on 19in for the same reason a 19" rack does: an IKEA Lack is
 * 19" across the inside. A form factor added later needs no entry here.
 *
 * The per-rack `widthMm` override is deliberately not consulted. It is
 * ambiguous — `geometry.ts` reads it as the mounting width in one place and the
 * outer width in another, and the settings form fills it from the form factor's
 * outer figure — so it is not something to refuse hardware over. A custom rack
 * that is really 10" should say so with its form factor.
 */
export function rackMountWidth(formFactor: string): MountWidth | null {
  const mm = rackFormFactor(formFactor).mountingWidthMm;
  if (mm == null) return null;

  for (const width of ["19in", "10in", "5in"] as const) {
    const needs = mountWidthMm(width);
    if (needs != null && mm >= needs) return width;
  }
  return "5in";
}

/**
 * Whether a device's ears fit a rack's rails.
 *
 * Only too wide is refused. Narrower is left alone on purpose: a 10" switch
 * really does end up bolted into a 19" rack on a bracket or a shelf tray, and
 * refusing that would turn a rule about physics into an argument with somebody
 * about their own hardware.
 */
export function fitsRackWidth(device: MountWidth, rack: MountWidth | null): boolean {
  if (device === "any" || rack === null) return true;
  const needs = mountWidthMm(device);
  const has = mountWidthMm(rack);
  return needs == null || has == null || needs <= has;
}

/**
 * What a device must be, when nothing has said.
 *
 * Derived rather than curated, because the catalogue is two hundred models and
 * counting and the fields already carry the answer:
 *
 *  - 0U is a desktop box or a bare board. No ears, never on rails.
 *  - A fraction-width unit is narrower than the rack it was described in. Half
 *    of 19" is 225mm and a third is 150mm, both of which clear 10" rails
 *    (254mm) and neither of which clears 5" (127mm) — so 10in is the honest
 *    class for both. Every such entry in the catalogue today is a MikroTik
 *    desktop box whose own notes say exactly that.
 *  - Anything else full-width and on rails is 19" gear.
 *
 * This reads a *catalogue model*, whose U height is an honest description of
 * the hardware. A device row's is not — migration 0002 gave every device at
 * least 1U — so devices go through `inferredMountWidth` instead.
 */
export function defaultMountWidth(uHeight: number, widthFraction: string): MountWidth {
  if (uHeight === 0) return "any";
  return widthFraction === "full" ? "19in" : "10in";
}

/**
 * The same question for a device that predates the field — one read back from
 * an older export, or restored from an era captured before this existed.
 *
 * Where a catalogue model can be trusted to say 0U, a device cannot, so the
 * type carries the weight instead: a `sbc` or a `mini-pc` has no ears whatever
 * height somebody gave it. `db/migrations/0003_tranquil_gorgon.sql` backfills
 * existing rows by exactly this rule, and the two must not drift.
 */
export function inferredMountWidth(device: {
  mountStyle: string;
  typeSlug: string;
  uHeight: number;
  widthFraction: string;
}): MountWidth {
  if (device.mountStyle !== "rackmount") return "any";
  if (device.uHeight === 0 || !deviceType(device.typeSlug).consumesU) return "any";
  return device.widthFraction === "full" ? "19in" : "10in";
}

/**
 * Reads as `19" rack ears will not fit a 10" rack.`
 *
 * Shared so the palette's greyed-out tooltip, the drag preview, the server's
 * refusal and the warning over an already-mounted device cannot word the same
 * fact four different ways.
 */
export function tooWideMessage(device: MountWidth, formFactor: string): string {
  return `${MOUNT_WIDTH_LABELS[device]} will not fit a ${rackFormFactor(formFactor).label}.`;
}
