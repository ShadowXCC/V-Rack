"use client";

import * as React from "react";
import type { FacetId } from "@/lib/catalog/facets";
import type { ChosenFacet, OpenFacet } from "@/lib/catalog/paletteFilter";
import { Select } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

/**
 * The palette's filter controls.
 *
 * Purely presentational: which facets are worth asking, and what the options
 * are, is decided in `lib/catalog/paletteFilter.ts` so it can be tested without
 * a renderer. This file owns the two things that need a DOM — the layout, and
 * where focus goes when a control disappears out from under it.
 *
 * An answered facet collapses out of the select stack and into a chip rather
 * than staying on screen showing its own answer. The palette column is 16rem
 * wide and 36rem tall, so every row an answer keeps is a row the list of
 * hardware does not get; and a chip beside a select that already displays the
 * same value would be saying it twice.
 */

export interface PaletteFiltersProps {
  /** The facets worth asking next, already capped and ordered. */
  open: OpenFacet[];
  /** What has been answered, in the order it was asked. */
  chosen: ChosenFacet[];
  onChoose: (id: FacetId, value: string) => void;
  onRemove: (id: FacetId) => void;
  onClear: () => void;
  /**
   * Where focus lands when answering a facet leaves no other control to move
   * to. The search box, in practice — the one thing above this that is always
   * there.
   */
  fallbackFocusRef?: React.RefObject<HTMLElement | null>;
}

/** What a select is called in the DOM, so focus can be handed back to it. */
function selectId(id: string): string {
  return `palette-facet-${id}`;
}

type Pending =
  | { kind: "chose"; id: FacetId }
  | { kind: "removed"; id: FacetId }
  | { kind: "cleared" };

export function PaletteFilters({
  open,
  chosen,
  onChoose,
  onRemove,
  onClear,
  fallbackFocusRef,
}: PaletteFiltersProps) {
  /**
   * Where focus is owed, set by whichever control is about to unmount itself.
   *
   * A ref rather than state: it is a note left for the next render, not
   * something rendered, and storing it in state would mean a second render
   * whose only job is to forget it again.
   */
  const pendingRef = React.useRef<Pending | null>(null);

  /**
   * Answering a facet unmounts the select you were in, and removing a chip
   * unmounts the chip. Either way the browser drops focus to the body, which on
   * a keyboard means starting again from the top of the page. So every action
   * says where focus should go next and this puts it there once the new controls
   * have rendered.
   */
  React.useEffect(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;

    const ids =
      pending.kind === "removed"
        ? // Its select is back in the stack, which is both the most predictable
          // landing spot and where you would go to change your mind.
          [pending.id, ...open.map((facet) => facet.id)]
        : pending.kind === "cleared"
          ? open.map((facet) => facet.id)
          : open
              .filter((facet) => facet.id !== pending.id)
              .map((facet) => facet.id);

    for (const id of ids) {
      const element = document.getElementById(selectId(id));
      if (element) {
        element.focus();
        return;
      }
    }
    fallbackFocusRef?.current?.focus();
    // `chosen` is in the list because removing the last chip changes it without
    // necessarily changing `open`.
  }, [open, chosen, fallbackFocusRef]);

  if (open.length === 0 && chosen.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5 mt-1.5">
      {chosen.length > 0 && (
        // Chips before the selects: the control that undoes an answer sits next
        // to the answer, and ahead of the questions still to come.
        <div className="flex flex-wrap items-center gap-1">
          {chosen.map((chip) => (
            <button
              key={`${chip.id}:${chip.value}`}
              type="button"
              onClick={() => {
                onRemove(chip.id);
                pendingRef.current = { kind: "removed", id: chip.id };
              }}
              // 16rem has no room for "Category: Networking", so the facet's own
              // name lives in the accessible name instead of on screen.
              aria-label={`Remove ${chip.label} filter: ${chip.valueLabel}`}
              title={`${chip.label}: ${chip.valueLabel}`}
              className={cn(
                "flex items-center gap-1 rounded border border-accent/50 bg-accent/10",
                "px-1.5 py-0.5 text-[10px] text-ink transition-colors",
                "hover:border-accent hover:bg-accent/15",
                "focus-visible:outline-2 focus-visible:outline-accent",
              )}
            >
              <span className="truncate max-w-28">{chip.valueLabel}</span>
              <Icon name="close" size={9} className="shrink-0 text-ink-muted" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onClear();
              pendingRef.current = { kind: "cleared" };
            }}
            aria-label="Clear all filters"
            className={cn(
              "text-[10px] text-ink-muted underline transition-colors",
              "hover:text-ink focus-visible:outline-2 focus-visible:outline-accent",
            )}
          >
            Clear all
          </button>
        </div>
      )}

      {open.map((facet) => (
        <Select
          key={facet.id}
          id={selectId(facet.id)}
          // Never holds a value: choosing one collapses the facet into a chip,
          // so this control's whole life is spent unanswered.
          value=""
          onChange={(event) => {
            const value = event.target.value;
            if (!value) return;
            onChoose(facet.id, value);
            pendingRef.current = { kind: "chose", id: facet.id };
          }}
          aria-label={`Filter by ${facet.label}`}
        >
          <option value="">{facet.label}</option>
          {facet.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label} ({option.count})
            </option>
          ))}
        </Select>
      ))}
    </div>
  );
}
