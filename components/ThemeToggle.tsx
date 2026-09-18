"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

const COOKIE = "vrack_theme";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readTheme(): "dark" | "light" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/**
 * Theme switch.
 *
 * The current theme is read from the `data-theme` attribute the server already
 * set, through `useSyncExternalStore` rather than an effect — the DOM is the
 * source of truth here, and mirroring it into state on mount would mean an
 * extra render and a first paint with the wrong icon.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "dark" as const);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    // One year, lax, path-wide: enough for the preference to stick without
    // needing an account or a server round trip.
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    // Every toggle on the page re-reads the attribute, so a header and a
    // sidebar copy never disagree about which icon to show.
    listeners.forEach((listener) => listener());
  }

  return (
    <button
      type="button"
      onClick={toggle}
      title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      aria-label={
        theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
      }
      className={cn(
        "inline-flex h-8 w-8 items-center justify-center rounded-md border border-hairline",
        "text-ink-secondary hover:text-ink hover:bg-surface-2 transition-colors",
        className,
      )}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} size={15} />
    </button>
  );
}
