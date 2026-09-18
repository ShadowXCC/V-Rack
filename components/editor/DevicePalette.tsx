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
 */

export interface DevicePaletteProps {
  models: CatalogModel[];
  onPick: (model: CatalogModel | null, typeSlug: string) => void;
  targetLabel?: string;
  disabled?: boolean;
}

export function DevicePalette({
  models,
  onPick,
  targetLabel,
  disabled,
}: DevicePaletteProps) {
  const [query, setQuery] = React.useState("");

  const results = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    const terms = q.split(/\s+/);
    return models.filter((model) => {
      const haystack = [model.vendor, model.model, ...model.aliases, model.typeSlug]
        .join(" ")
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [models, query]);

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
              <ul className="flex flex-col gap-1">
                {list.map((model) => (
                  <li key={model.slug}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onPick(model, model.typeSlug)}
                      className={cn(
                        "w-full text-left rounded border border-hairline bg-surface-2/50 px-2 py-1.5",
                        "hover:border-accent/50 hover:bg-surface-2 transition-colors",
                        "focus-visible:outline-2 focus-visible:outline-accent",
                        "disabled:opacity-50 disabled:pointer-events-none",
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
                          <span className="text-[10px] font-mono text-ink-muted shrink-0">
                            {model.uHeight}U
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-1.5 mt-0.5 pl-[18px]">
                        <span className="text-[10px] text-ink-muted truncate">
                          {model.vendor}
                        </span>
                        {model.powerIdleW != null && (
                          <span className="text-[10px] text-ink-muted/70 font-mono shrink-0">
                            {model.powerIdleW} W
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        {results.length === 0 && (
          <p className="text-xs text-ink-muted py-2">
            Nothing in the catalogue matches “{query}”. Add it as a generic
            device below, or contribute the model to the project.
          </p>
        )}

        <section className="border-t border-hairline pt-3">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
            Without a catalogue entry
          </h3>
          <p className="text-[10px] text-ink-muted mb-2 leading-relaxed">
            Start blank and fill in your own specifications.
          </p>
          <ul className="grid grid-cols-2 gap-1">
            {Object.values(DEVICE_TYPES).map((type) => (
              <li key={type.slug}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(null, type.slug)}
                  className={cn(
                    "w-full flex items-center gap-1.5 rounded border border-hairline px-1.5 py-1",
                    "text-[11px] text-ink-secondary hover:border-accent/50 hover:text-ink transition-colors",
                    "disabled:opacity-50 disabled:pointer-events-none",
                  )}
                >
                  <Icon
                    name={iconForDeviceType(type.slug)}
                    size={11}
                    className="shrink-0"
                  />
                  <span className="truncate">{type.label}</span>
                </button>
              </li>
            ))}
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
