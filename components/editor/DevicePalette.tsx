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
  isFiltering,
  matchesDeviceType,
  matchesModel,
  paletteFilter,
} from "@/lib/catalog/paletteFilter";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Input } from "@/components/ui/Field";
import { Badge } from "@/components/ui/Primitives";

/**
 * The catalogue palette.
 *
 * Search runs over vendor, model and alias, because people look for "R730" or
 * "USW-Pro" rather than the full product name. Picking a catalogue entry
 * prefills the U height, power figures, ports and specs; the generic types at
 * the bottom exist for everything the catalogue does not know yet.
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
   * Changes whenever a new add-target is armed, which pulls focus into the
   * search box. That is the only confirmation a keyboard user gets that the
   * click on a unit or a host actually armed anything.
   */
  focusToken?: string | null;
}

export function DevicePalette({
  models,
  onPick,
  onDragStart,
  targetLabel,
  disabled,
  blocks,
  focusToken,
}: DevicePaletteProps) {
  const [query, setQuery] = React.useState("");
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

  const filter = React.useMemo(() => paletteFilter(query), [query]);
  const searching = isFiltering(filter);

  const results = React.useMemo(() => {
    if (!searching) return models;
    return models.filter((model) => matchesModel(model, filter));
  }, [models, filter, searching]);

  /**
   * Which generic types the search points at, or null when nothing is being
   * searched. Null rather than an empty set, because "no search" and "a search
   * that matched no type" want opposite things on screen.
   */
  const typeMatches = React.useMemo(() => {
    if (!searching) return null;
    return new Set(
      Object.values(DEVICE_TYPES)
        .filter((type) => matchesDeviceType(type, filter))
        .map((type) => type.slug),
    );
  }, [filter, searching]);

  const matchCount = typeMatches?.size ?? 0;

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
                  section alone runs to well over a hundred models. */}
              {searching ? (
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

        {results.length === 0 && (
          <p className="text-xs text-ink-muted py-2">
            Nothing in the catalogue matches “{query}”. Add it as a generic
            device {matchCount > 0 ? "highlighted below" : "below"}, or
            contribute the model to the project.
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
          <ul className="grid grid-cols-2 gap-1">
            {Object.values(DEVICE_TYPES).map((type) => {
              // A generic device arrives at its type's default height, which is
              // what has to fit — the inspector can resize it afterwards.
              // Nothing that never claims a unit can be refused by one.
              const blocked = type.consumesU
                ? blocks?.(null, type.slug) ?? null
                : null;
              // Matched tiles are marked, never filtered or dimmed: this
              // section is the fallback for everything the catalogue misses,
              // so the other twenty-odd stay just as pickable.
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
