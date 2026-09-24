import type { CatalogModel } from "./schema";
import { DEVICE_GROUP_LABELS, type DeviceTypeDef } from "@/lib/specs/deviceTypes";

/**
 * What the device palette is narrowing by.
 *
 * The palette shows two lists over two different shapes: catalogue models, and
 * the generic device types you start blank from. They are separate code paths,
 * and for a long time only the first one was wired to the search box — so a
 * search for "pfSense" emptied the catalogue while the Firewall tile that
 * answers it sat there looking untouched.
 *
 * One object both lists read fixes that for good. A filter added here reaches
 * the catalogue rows and the blank tiles at the same time, rather than only the
 * half that remembered to ask.
 */
export interface PaletteFilter {
  /** Lower-cased search terms, ANDed together. Empty when the box is empty. */
  terms: string[];
}

/** Reads the palette's controls into a filter. */
export function paletteFilter(query: string): PaletteFilter {
  const q = query.trim().toLowerCase();
  return { terms: q ? q.split(/\s+/) : [] };
}

/** Whether anything is being narrowed at all. */
export function isFiltering(filter: PaletteFilter): boolean {
  return filter.terms.length > 0;
}

/**
 * The one comparison both lists share, so they can never drift on what
 * counts as a match. An empty filter matches everything.
 */
function matchesTerms(filter: PaletteFilter, haystack: string[]): boolean {
  const hay = haystack.join(" ").toLowerCase();
  return filter.terms.every((term) => hay.includes(term));
}

/**
 * Search spans vendor, model and alias because people look for "R730" or
 * "USW-Pro" rather than the full product name, and the type slug because
 * "switch" should find switches.
 */
export function matchesModel(model: CatalogModel, filter: PaletteFilter): boolean {
  return matchesTerms(filter, [
    model.vendor,
    model.model,
    ...model.aliases,
    model.typeSlug,
  ]);
}

/**
 * A device type has no aliases, but its description carries the names people
 * actually type — "Synology, QNAP", "pfSense, OPNsense", "Raspberry Pi" — so it
 * stands in for them. That is what makes a search the catalogue cannot answer
 * still point at the blank tile that can. The group label is in for the sake of
 * "power" finding the PDU and the UPS.
 */
export function matchesDeviceType(
  type: DeviceTypeDef,
  filter: PaletteFilter,
): boolean {
  return matchesTerms(filter, [
    type.label,
    type.slug,
    DEVICE_GROUP_LABELS[type.group],
    type.description,
  ]);
}
