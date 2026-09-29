import type { CatalogModel } from "./schema";
import {
  MAX_OPEN_FACETS,
  PALETTE_FACETS,
  facetDef,
  type FacetDef,
  type FacetId,
} from "./facets";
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
 *
 * The two halves of that object are deliberately not equivalent. A typed query
 * is a guess at a name, so it *marks* a blank tile and leaves the rest pickable.
 * A facet is a statement about what you want, so a type that contradicts it is
 * withdrawn. `matchesDeviceType` and `allowsDeviceType` are that difference.
 */

/**
 * What has been picked, facet id → chosen values.
 *
 * Arrays even though every control is single-select, so that offering a second
 * value later is a change to the controls rather than to the data: within a
 * facet values are ORed, across facets ANDed, which is the only thing a second
 * value could sensibly mean. Plain strings and plain arrays, so the whole object
 * stays JSON-serialisable if it ever needs to be handed somewhere.
 */
export type FacetChoices = Readonly<Partial<Record<FacetId, readonly string[]>>>;

/** The same shape while it is being built up. */
type MutableChoices = Partial<Record<FacetId, readonly string[] | undefined>>;

export interface PaletteFilter {
  /** Lower-cased search terms, ANDed together. Empty when the box is empty. */
  terms: string[];
  /** The facet choices. Empty when nothing has been picked. */
  choices: FacetChoices;
}

/** Reads the palette's controls into a filter. */
export function paletteFilter(
  query: string,
  choices: FacetChoices = {},
): PaletteFilter {
  const q = query.trim().toLowerCase();
  return { terms: q ? q.split(/\s+/) : [], choices };
}

/** Whether something is being typed. Marks blank tiles; never hides them. */
export function isSearching(filter: PaletteFilter): boolean {
  return filter.terms.length > 0;
}

/** Whether a facet has been answered. Hides what contradicts it. */
export function hasFacets(filter: PaletteFilter): boolean {
  return Object.values(filter.choices).some((values) => (values?.length ?? 0) > 0);
}

/** Whether anything is being narrowed at all. */
export function isFiltering(filter: PaletteFilter): boolean {
  return isSearching(filter) || hasFacets(filter);
}

/**
 * The one comparison both lists share, so they can never drift on what
 * counts as a match. An empty filter matches everything.
 */
function matchesTerms(filter: PaletteFilter, haystack: string[]): boolean {
  const hay = haystack.join(" ").toLowerCase();
  return filter.terms.every((term) => hay.includes(term));
}

/** Every answered facet, in registry order. */
function* answered(
  choices: FacetChoices,
): Generator<[FacetId, readonly string[]]> {
  for (const def of PALETTE_FACETS) {
    const values = choices[def.id as FacetId];
    if (values && values.length > 0) yield [def.id as FacetId, values];
  }
}

/**
 * Whether the model satisfies every answered facet.
 *
 * A facet the model cannot answer excludes it. Unknown is not a match — the
 * honest reading, and the one that makes "is this facet worth shipping" a
 * question about how much of the catalogue fills the field in.
 */
function matchesFacets(model: CatalogModel, filter: PaletteFilter): boolean {
  for (const [id, values] of answered(filter.choices)) {
    const mine = facetDef(id).of(model);
    if (!mine.some((value) => values.includes(value))) return false;
  }
  return true;
}

/**
 * Search spans vendor, model and alias because people look for "R730" or
 * "USW-Pro" rather than the full product name, and the type slug because
 * "switch" should find switches. The facets then narrow what is left.
 */
export function matchesModel(model: CatalogModel, filter: PaletteFilter): boolean {
  return (
    matchesTerms(filter, [
      model.vendor,
      model.model,
      ...model.aliases,
      model.typeSlug,
    ]) && matchesFacets(model, filter)
  );
}

/**
 * A device type has no aliases, but its description carries the names people
 * actually type — "Synology, QNAP", "pfSense, OPNsense", "Raspberry Pi" — so it
 * stands in for them. That is what makes a search the catalogue cannot answer
 * still point at the blank tile that can. The group label is in for the sake of
 * "power" finding the PDU and the UPS.
 *
 * Text only, on purpose: this answers "does the query point here", which is what
 * marks a tile. Whether a tile is offered at all is `allowsDeviceType`.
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

/**
 * Whether the facets still offer this type as a blank start.
 *
 * Only facets that define `ofType` get a say, which today is Category and
 * Device type. The rest describe a product, and a blank start is not one: it has
 * no vendor, it takes its mounting width from the rack, and its height is
 * whatever the inspector sets next. Letting RU height withdraw the blank PDU
 * tile from somebody who picked 1U and was about to make it 1U would be a filter
 * arguing with itself.
 */
export function allowsDeviceType(
  type: DeviceTypeDef,
  filter: PaletteFilter,
): boolean {
  for (const [id, values] of answered(filter.choices)) {
    const ofType = facetDef(id).ofType;
    if (!ofType) continue;
    if (!ofType(type).some((value) => values.includes(value))) return false;
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* Which facets to offer next                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Whether every model gives this facet the same single answer.
 *
 * A question with one answer has been answered already, so it satisfies
 * `requires` as if it had been picked. That is what keeps the drill-down alive
 * in a palette scoped to one category — the cloud's — where Category is never
 * asked and everything below it would otherwise wait on it for ever.
 */
function settled(def: FacetDef, models: CatalogModel[]): boolean {
  let only: string | null = null;
  for (const model of models) {
    const values = def.of(model);
    if (values.length !== 1) return false;
    if (only === null) only = values[0]!;
    else if (values[0] !== only) return false;
  }
  return only !== null;
}

export interface FacetOption {
  value: string;
  label: string;
  /** How many of the candidates this option would leave. */
  count: number;
}

export interface OpenFacet {
  id: FacetId;
  label: string;
  options: FacetOption[];
}

/**
 * Whether answering this facet would change anything.
 *
 * Two or more options obviously split the candidates. One option splits them
 * too, as long as some candidate cannot answer — that is what keeps a one-sided
 * flag like "fanless" useful. One option every candidate shares narrows nothing
 * and is not worth a row.
 */
function splits(options: FacetOption[], candidates: number): boolean {
  if (options.length >= 2) return true;
  const only = options[0];
  return only != null && only.count < candidates;
}

/**
 * The facets worth offering next, in registry order, capped.
 *
 * Options come from the models currently on screen rather than the whole
 * catalogue, which is what makes the drill-down progressive without anybody
 * maintaining a table of which filter belongs to which device type: ask a stack
 * of switches whether they differ on CPU brand and the answer is no, so the
 * question is not asked.
 */
export function openFacets(
  candidates: CatalogModel[],
  filter: PaletteFilter,
  limit = MAX_OPEN_FACETS,
): OpenFacet[] {
  const done = new Set<string>();
  for (const [id] of answered(filter.choices)) done.add(id);
  for (const def of PALETTE_FACETS) {
    if (!done.has(def.id) && settled(def, candidates)) done.add(def.id);
  }

  const pending = PALETTE_FACETS.filter(
    (def) =>
      !done.has(def.id) && (def.requires ?? []).every((id) => done.has(id)),
  );
  if (pending.length === 0) return [];

  // One pass over the candidates accumulating every pending facet at once,
  // rather than a pass per facet, so a model's specs are read once.
  const tallies = new Map<string, Map<string, number>>(
    pending.map((def) => [def.id, new Map<string, number>()]),
  );
  for (const model of candidates) {
    for (const def of pending) {
      const tally = tallies.get(def.id)!;
      for (const value of def.of(model)) {
        tally.set(value, (tally.get(value) ?? 0) + 1);
      }
    }
  }

  const out: OpenFacet[] = [];
  for (const def of pending) {
    if (out.length >= limit) break;

    const options = [...tallies.get(def.id)!.entries()].map(
      ([value, count]): FacetOption => ({
        value,
        label: def.labelOf(value),
        count,
      }),
    );
    if (!splits(options, candidates.length)) continue;

    const sortOf = def.sortOf;
    options.sort((a, b) =>
      sortOf
        ? sortOf(a.value) - sortOf(b.value) || a.label.localeCompare(b.label)
        : a.label.localeCompare(b.label),
    );

    out.push({ id: def.id as FacetId, label: def.label, options });
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Changing an answer                                                         */
/* -------------------------------------------------------------------------- */

export interface ChosenFacet {
  id: FacetId;
  /** The facet's own name, for the chip's accessible name. */
  label: string;
  value: string;
  /** The value's wording, which is all the chip has room to show. */
  valueLabel: string;
}

/** The answers so far, in the order they were asked. */
export function chosenFacets(filter: PaletteFilter): ChosenFacet[] {
  const out: ChosenFacet[] = [];
  for (const [id, values] of answered(filter.choices)) {
    const def = facetDef(id);
    for (const value of values) {
      out.push({ id, label: def.label, value, valueLabel: def.labelOf(value) });
    }
  }
  return out;
}

/**
 * Drops answers that can no longer hold: one whose `requires` went unanswered,
 * and one no model still on the table carries.
 *
 * Surgical rather than "reset everything below the facet that changed", so
 * moving Category from Networking to Compute keeps a Vendor of Dell and loses
 * only the Switch.
 *
 * Judged in registry order against the answers *above* each facet, never the
 * ones below. That asymmetry is the whole rule and it has to be that way round:
 * judging against every other answer makes the outcome depend on which facet
 * happens to be examined first, so moving Category to Compute would find itself
 * contradicted by the Switch it is about to invalidate and drop the answer the
 * user just gave. Registry order is generality order — every `requires` names an
 * earlier entry — so the more general answer always wins, which is what the
 * drill-down means. One pass suffices for the same reason.
 */
export function pruneChoices(
  models: CatalogModel[],
  choices: FacetChoices,
): FacetChoices {
  const kept: MutableChoices = {};

  for (const def of PALETTE_FACETS) {
    const id = def.id as FacetId;
    const values = choices[id];
    if (!values || values.length === 0) continue;

    const above = paletteFilter("", kept);
    const pool = models.filter((model) => matchesFacets(model, above));

    const unmet = (def.requires ?? []).some((need) => {
      const held = kept[need as FacetId];
      if (held && held.length > 0) return false;
      return !settled(facetDef(need as FacetId), pool);
    });
    if (unmet) continue;

    const holds = pool.some((model) =>
      def.of(model).some((value) => values.includes(value)),
    );
    if (holds) kept[id] = values;
  }

  return kept;
}

/** Answers one facet, then drops whatever that answer invalidated. */
export function applyChoice(
  models: CatalogModel[],
  choices: FacetChoices,
  id: FacetId,
  value: string,
): FacetChoices {
  return pruneChoices(models, { ...choices, [id]: [value] });
}

/** Unanswers one facet, then drops whatever depended on it. */
export function removeChoice(
  models: CatalogModel[],
  choices: FacetChoices,
  id: FacetId,
): FacetChoices {
  const next: MutableChoices = { ...choices };
  delete next[id];
  return pruneChoices(models, next);
}
