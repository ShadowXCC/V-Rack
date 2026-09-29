"use client";

import * as React from "react";
import type { CatalogModel } from "@/lib/catalog/schema";
import {
  DEVICE_GROUP_LABELS,
  DEVICE_GROUP_ORDER,
  DEVICE_TYPES,
  deviceType,
  type DeviceTypeDef,
} from "@/lib/specs/deviceTypes";
import {
  allowsDeviceType,
  applyChoice,
  chosenFacets,
  hasFacets,
  isSearching,
  matchesDeviceType,
  matchesModel,
  openFacets,
  paletteFilter,
  removeChoice,
  type FacetChoices,
} from "@/lib/catalog/paletteFilter";
import type { FacetId } from "@/lib/catalog/facets";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Input } from "@/components/ui/Field";
import { Badge } from "@/components/ui/Primitives";
import { PaletteFilters } from "./PaletteFilters";

/**
 * The catalogue palette.
 *
 * Search runs over vendor, model and alias, because people look for "R730" or
 * "USW-Pro" rather than the full product name. Picking a catalogue entry
 * prefills the U height, power figures, ports and specs; the generic types at
 * the bottom exist for everything the catalogue does not know yet.
 *
 * Two hundred models in, a name is no longer enough to go on: you cannot type
 * your way to "a 1U managed switch with 10G uplinks" without already knowing
 * what it is called. So under the box is a drill-down — category, then device
 * type, then whatever the models still on screen actually differ by. Which
 * questions those are is worked out in `paletteFilter.ts` from the candidates
 * themselves, so nothing here holds an opinion about what a switch has.
 *
 * An entry can be picked two ways, and both matter. Dragging it onto the rack
 * is the direct one. Clicking it fills whatever the rack has armed — which is
 * the path a keyboard takes, and the path touch takes, so the drag is layered
 * over it rather than replacing it.
 */

export interface DevicePaletteProps {
  models: CatalogModel[];
  onPick: (model: CatalogModel | null, typeSlug: string) => void;
  /**
   * Picks an entry up to be dropped on the rack. Left out where there is
   * nothing to drop onto, which is what makes the rows stop offering it.
   */
  onDragStart?: (
    model: CatalogModel | null,
    typeSlug: string,
    event: React.PointerEvent,
  ) => void;
  targetLabel?: string;
  disabled?: boolean;
  /**
   * Why this entry cannot be added here, or null when it can.
   *
   * Asked with the entry itself rather than with measurements taken from it,
   * because what a model actually becomes in a rack is a rule the server owns
   * — a 0U entry takes its type's default height, a bare tile inherits the
   * rack's width — and the palette has no business restating it.
   *
   * The reason is worded by the caller, because only it knows what is being
   * added to: a unit that is too short and a rack that is too narrow are
   * different refusals, and the second one holds whether or not a unit has
   * been picked. Left out entirely where nothing can be refused.
   */
  blocks?: (model: CatalogModel | null, typeSlug: string) => string | null;
  /**
   * Whether a type belongs in what is being added to at all.
   *
   * Unlike `blocks`, what fails this is left out rather than greyed: a cloud
   * service is not a server that happens to be the wrong size for the rack, it
   * is a different kind of thing, and the cloud has no use for hardware.
   */
  fits?: (typeSlug: string) => boolean;
  /**
   * Changes whenever a new add-target is armed, which pulls focus into the
   * search box. That is the only confirmation a keyboard user gets that the
   * click on a unit or a host actually armed anything.
   */
  focusToken?: string | null;
}

export function DevicePalette({
  models: allModels,
  onPick,
  onDragStart,
  targetLabel,
  disabled,
  blocks,
  fits,
  focusToken,
}: DevicePaletteProps) {
  const [query, setQuery] = React.useState("");
  const [choices, setChoices] = React.useState<FacetChoices>({});
  const [openVendors, setOpenVendors] = React.useState<Set<string>>(new Set());
  const searchRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (focusToken) searchRef.current?.focus();
  }, [focusToken]);

  function toggleVendor(key: string) {
    setOpenVendors((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** One catalogue entry. Shared by the flat search list and the vendor folders. */
  function modelRow(model: CatalogModel) {
    // A pick that cannot work is better greyed out than refused after the click.
    const blocked = blocks?.(model, model.typeSlug) ?? null;
    return (
      <button
        type="button"
        disabled={disabled || blocked != null}
        title={blocked ?? undefined}
        onClick={() => onPick(model, model.typeSlug)}
        onPointerDown={(event) =>
          onDragStart?.(model, model.typeSlug, event)
        }
        className={cn(
          "w-full text-left rounded border border-hairline bg-surface-2/50 px-2 py-1.5",
          "hover:border-accent/50 hover:bg-surface-2 transition-colors",
          "focus-visible:outline-2 focus-visible:outline-accent",
          "disabled:opacity-50 disabled:pointer-events-none",
          onDragStart && "cursor-grab active:cursor-grabbing",
        )}
      >
        <span className="flex items-center gap-1.5">
          <Icon
            name={iconForDeviceType(model.typeSlug)}
            size={12}
            className="text-ink-muted shrink-0"
          />
          <span className="text-xs text-ink truncate flex-1 min-w-0">
            {model.model}
          </span>
          {model.uHeight > 0 && (
            <span
              className={cn(
                "text-[10px] font-mono shrink-0",
                blocked ? "text-danger" : "text-ink-muted",
              )}
            >
              {model.uHeight}U
            </span>
          )}
        </span>
        <span className="flex items-center gap-1.5 mt-0.5 pl-[18px]">
          <span className="text-[10px] text-ink-muted truncate">
            {blocked ?? model.vendor}
          </span>
          {!blocked && model.powerIdleW != null && (
            <span className="text-[10px] text-ink-muted/70 font-mono shrink-0">
              {model.powerIdleW} W
            </span>
          )}
        </span>
      </button>
    );
  }

  /** Everything the palette can offer here, before anything narrows it. */
  const models = React.useMemo(
    () => (fits ? allModels.filter((model) => fits(model.typeSlug)) : allModels),
    [allModels, fits],
  );
  const types = React.useMemo(
    () => Object.values(DEVICE_TYPES).filter((type) => fits?.(type.slug) ?? true),
    [fits],
  );

  const filter = React.useMemo(() => paletteFilter(query, choices), [query, choices]);
  const searching = isSearching(filter);
  const faceted = hasFacets(filter);

  const results = React.useMemo(() => {
    if (!searching && !faceted) return models;
    return models.filter((model) => matchesModel(model, filter));
  }, [models, filter, searching, faceted]);

  /** The questions worth asking of what is left, and the answers so far. */
  const facets = React.useMemo(() => openFacets(results, filter), [results, filter]);
  const chips = React.useMemo(() => chosenFacets(filter), [filter]);

  function handleChoose(id: FacetId, value: string) {
    setChoices((current) => applyChoice(models, current, id, value));
  }

  function handleRemove(id: FacetId) {
    setChoices((current) => removeChoice(models, current, id));
  }

  /**
   * Which generic types the search points at, or null when nothing is being
   * searched. Null rather than an empty set, because "no search" and "a search
   * that matched no type" want opposite things on screen.
   */
  const typeMatches = React.useMemo(() => {
    if (!searching) return null;
    return new Set(
      types
        .filter((type) => matchesDeviceType(type, filter))
        .map((type) => type.slug),
    );
  }, [types, filter, searching]);

  /** The blank-start types the facets still offer. See `allowsDeviceType`. */
  const allowedTypes = React.useMemo(
    () => types.filter((type) => allowsDeviceType(type, filter)),
    [types, filter],
  );

  // Counted over the tiles actually on screen, so the number never refers to
  // something a facet has withdrawn.
  const matchCount = typeMatches
    ? allowedTypes.filter((type) => typeMatches.has(type.slug)).length
    : 0;

  const grouped = React.useMemo(() => {
    const map = new Map<DeviceTypeDef["group"], CatalogModel[]>();
    for (const model of results) {
      const group = deviceType(model.typeSlug).group;
      const list = map.get(group) ?? [];
      list.push(model);
      map.set(group, list);
    }
    return map;
  }, [results]);

  /** A category's models as vendor folders, vendors alphabetical. */
  function byVendor(list: CatalogModel[]): [string, CatalogModel[]][] {
    const map = new Map<string, CatalogModel[]>();
    for (const model of list) {
      const existing = map.get(model.vendor) ?? [];
      existing.push(model);
      map.set(model.vendor, existing);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }

  return (
    <div className="flex flex-col gap-3 min-h-0">
      <div>
        <div className="relative">
          <Icon
            name="search"
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
          />
          <Input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search hardware…"
            className="pl-7"
            aria-label="Search the hardware catalogue"
          />
        </div>

        {/* Outside the scroll container, with the search box, so answering a
            facet never scrolls the control you are using out of view. */}
        <PaletteFilters
          open={facets}
          chosen={chips}
          onChoose={handleChoose}
          onRemove={handleRemove}
          onClear={() => setChoices({})}
          fallbackFocusRef={searchRef}
        />

        {/* The effect of a filter is otherwise entirely off-screen for anyone
            not looking at the list.

            `aria-live` without `role="status"`, which would be the usual
            shorthand for it: each editor already has one status region for what
            a drag is doing, and a second element answering to the same role
            makes "the announcement" ambiguous to anything looking one up. The
            announcement behaviour is identical either way. */}
        <p aria-live="polite" className="sr-only">
          {results.length} catalogue{" "}
          {results.length === 1 ? "entry" : "entries"}, {allowedTypes.length}{" "}
          blank {allowedTypes.length === 1 ? "type" : "types"}
        </p>

        {targetLabel && (
          <p className="text-[10px] text-ink-muted mt-1.5">
            Adding to {targetLabel}
          </p>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-4 pr-1">
        {DEVICE_GROUP_ORDER.map((group) => {
          const list = grouped.get(group);
          if (!list || list.length === 0) return null;

          return (
            <section key={group}>
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                {DEVICE_GROUP_LABELS[group]}
              </h3>
              {/* A search already spans vendor, model and alias, so its
                  results read best as one ranked list. Browsing without a
                  query is the case that needs the vendor folders: the compute
                  section alone runs to well over a hundred models.

                  Folders are about volume, though, not about filtering. Once
                  what is left is a handful, a folder is one more click between
                  you and the only five things that survived — so a short list
                  flattens whatever made it short. */}
              {searching || list.length <= 8 ? (
                <ul className="flex flex-col gap-1">
                  {list.map((model) => (
                    <li key={model.slug}>{modelRow(model)}</li>
                  ))}
                </ul>
              ) : (
                <ul className="flex flex-col gap-1">
                  {byVendor(list).map(([vendor, vendorModels]) => {
                    const key = `${group}:${vendor}`;
                    const open = openVendors.has(key);
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          onClick={() => toggleVendor(key)}
                          aria-expanded={open}
                          className={cn(
                            "w-full flex items-center gap-1.5 rounded px-1.5 py-1 text-left",
                            "hover:bg-surface-2 transition-colors",
                            "focus-visible:outline-2 focus-visible:outline-accent",
                          )}
                        >
                          <Icon
                            name={open ? "chevronDown" : "chevronRight"}
                            size={11}
                            className="text-ink-muted shrink-0"
                          />
                          <span className="text-xs text-ink-secondary truncate flex-1 min-w-0">
                            {vendor}
                          </span>
                          <span className="text-[10px] font-mono text-ink-muted shrink-0">
                            {vendorModels.length}
                          </span>
                        </button>
                        {open && (
                          <ul className="flex flex-col gap-1 mt-1 mb-1 pl-3">
                            {vendorModels.map((model) => (
                              <li key={model.slug}>{modelRow(model)}</li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}

        {/* Three cases, because the old sentence named the query and there may
            not be one — an empty list can now be the filters' doing. */}
        {results.length === 0 && (
          <p className="text-xs text-ink-muted py-2">
            {searching && faceted ? (
              <>Nothing matches “{query}” with these filters.</>
            ) : faceted ? (
              <>
                No catalogue entries match these filters. Start blank below, or
                clear a filter.
              </>
            ) : (
              <>
                Nothing in the catalogue matches “{query}”. Add it as a generic
                device {matchCount > 0 ? "highlighted below" : "below"}, or
                contribute the model to the project.
              </>
            )}
          </p>
        )}

        <section className="border-t border-hairline pt-3">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
            Without a catalogue entry
            {matchCount > 0 && (
              <span className="ml-1.5 text-accent whitespace-nowrap">
                {matchCount} match{matchCount === 1 ? "" : "es"}
              </span>
            )}
          </h3>
          <p className="text-[10px] text-ink-muted mb-2 leading-relaxed">
            Start blank and fill in your own specifications.
          </p>
          {allowedTypes.length === 0 && (
            <p className="text-[10px] text-ink-muted py-1">
              No blank type matches these filters.
            </p>
          )}
          <ul className="grid grid-cols-2 gap-1">
            {allowedTypes.map((type) => {
              // A generic device arrives at its type's default height, which is
              // what has to fit — the inspector can resize it afterwards.
              // Nothing that never claims a unit can be refused by one.
              const blocked = type.consumesU
                ? blocks?.(null, type.slug) ?? null
                : null;
              // A query marks a tile and hides none of them: it is a guess at a
              // name, and this section is the fallback for everything the
              // catalogue misses, so the other twenty-odd stay just as
              // pickable. A facet is the opposite kind of statement — it says
              // what you want — so Category and Device type do withdraw the
              // tiles they rule out, upstream in `allowsDeviceType`. The rest
              // describe a product rather than a type, and a blank start is not
              // a product: it has no vendor, its width comes from the rack, and
              // its height is whatever the inspector sets next.
              const matched = typeMatches?.has(type.slug) ?? false;
              return (
                <li key={type.slug}>
                  <button
                    type="button"
                    disabled={disabled || blocked != null}
                    title={blocked ?? undefined}
                    onClick={() => onPick(null, type.slug)}
                    onPointerDown={(event) =>
                      onDragStart?.(null, type.slug, event)
                    }
                    className={cn(
                      "w-full flex items-center gap-1.5 rounded border px-1.5 py-1",
                      "text-[11px] transition-colors",
                      "disabled:opacity-50 disabled:pointer-events-none",
                      matched
                        ? "border-accent/60 bg-accent/10 text-ink hover:border-accent hover:bg-accent/15"
                        : "border-hairline text-ink-secondary hover:border-accent/50 hover:text-ink",
                      onDragStart && "cursor-grab active:cursor-grabbing",
                    )}
                  >
                    <Icon
                      name={iconForDeviceType(type.slug)}
                      size={11}
                      className="shrink-0"
                    />
                    <span className="truncate">{type.label}</span>
                    {/* The tint is the whole signal otherwise, and a colour
                        is not one for everybody. */}
                    {matched && <span className="sr-only">, matches your search</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <p className="text-[10px] text-ink-muted leading-relaxed border-t border-hairline pt-3">
          <Badge>{models.length} models</Badge>{" "}
          bundled with this version. Missing yours? The catalogue is plain JSON
          in the repository — adding a model is a small pull request.
        </p>
      </div>
    </div>
  );
}
