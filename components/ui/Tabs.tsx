"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * The underline tab bar the admin switches panels with.
 *
 * Deliberately only the bar: it owns which tab looks active and nothing else.
 * The panels stay where they are rendered, because the three places that use
 * this disagree about what a hidden panel should do — the rack editor keeps
 * its settings form mounted so a half-typed draft survives a detour, while the
 * inspector's tabs are cheap enough to throw away.
 */

export interface TabBarProps<T extends string> {
  /** `[value, label]` pairs, in the order they are shown. */
  tabs: readonly (readonly [T, React.ReactNode])[];
  value: T;
  onChange: (value: T) => void;
  /** Names the set for a screen reader where no nearby heading does. */
  label?: string;
  /** Tabs holding something that needs fixing, marked with a red "!". */
  flagged?: readonly T[];
  /**
   * Layout only. `cn` is a plain joiner, so anything here that fights a class
   * below lands in the markup beside it and leaves the winner to CSS order.
   */
  className?: string;
}

export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
  label,
  flagged,
  className,
}: TabBarProps<T>) {
  return (
    <nav
      className={cn("flex border-b border-hairline", className)}
      role="tablist"
      aria-label={label}
    >
      {tabs.map(([tab, tabLabel]) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={value === tab}
          onClick={() => onChange(tab)}
          className={cn(
            "px-3 h-9 text-xs whitespace-nowrap border-b-2 -mb-px transition-colors",
            value === tab
              ? "border-accent text-accent font-medium"
              : "border-transparent text-ink-secondary hover:text-ink",
          )}
        >
          {tabLabel}
          {flagged?.includes(tab) && (
            <>
              <span
                aria-hidden="true"
                className="ml-1.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-danger text-[9px] font-bold leading-none text-white"
              >
                !
              </span>
              <span className="sr-only"> (needs fixing)</span>
            </>
          )}
        </button>
      ))}
    </nav>
  );
}
