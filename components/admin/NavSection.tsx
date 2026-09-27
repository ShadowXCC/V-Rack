"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { NavRecentItem } from "@/lib/admin/navRecents";

/**
 * One row of the admin sidebar, with or without a submenu.
 *
 * The link and the disclosure are deliberately separate controls. Hanging the
 * expand behaviour off the link itself would mean choosing between navigating
 * and opening when someone presses Enter on it; splitting them lets the link
 * stay an ordinary link and gives the submenu a real button to own
 * `aria-expanded`.
 *
 * Sections with nothing to list render as a plain link, so the nav has one
 * code path rather than two.
 */

export interface NavSectionProps {
  href: string;
  label: string;
  icon: IconName;
  active: boolean;
  /** Absent for the sections that have no deep link to offer. */
  items?: NavRecentItem[];
  allLabel?: string;
  /** Accessible name for the submenu toggle. */
  menuLabel?: string;
  showAll?: boolean;
  open: boolean;
  onOpenHover: () => void;
  onToggle: () => void;
  onClose: () => void;
  onNavigate: () => void;
}

export function NavSection({
  href,
  label,
  icon,
  active,
  items,
  allLabel,
  menuLabel,
  showAll = true,
  open,
  onOpenHover,
  onToggle,
  onClose,
  onNavigate,
}: NavSectionProps) {
  const toggleRef = React.useRef<HTMLButtonElement>(null);
  const panelId = `nav-sub-${label.toLowerCase().replace(/\W+/g, "-")}`;

  const rowClass = cn(
    "flex items-center gap-2.5 rounded-md px-2.5 h-9 text-xs transition-colors",
    active
      ? "bg-accent/12 text-accent font-medium"
      : "text-ink-secondary hover:text-ink hover:bg-surface-2",
  );

  if (!items || items.length === 0) {
    return (
      <Link
        href={href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={rowClass}
      >
        <Icon name={icon} size={14} />
        {label}
      </Link>
    );
  }

  return (
    <div
      // Only a mouse gets hover. A tap fires pointerenter and click together,
      // which would flash the menu open on the way to somewhere else.
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") onOpenHover();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          onClose();
          toggleRef.current?.focus();
        }
      }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onClose();
      }}
    >
      <div className={cn(rowClass, "pr-1")}>
        <Link
          href={href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className="flex items-center gap-2.5 flex-1 min-w-0 -my-2 py-2"
        >
          <Icon name={icon} size={14} />
          {label}
        </Link>
        <button
          ref={toggleRef}
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={menuLabel ?? `Recent ${label.toLowerCase()}`}
          className="shrink-0 rounded p-1 -mr-0.5 hover:bg-surface-2 hover:text-ink transition-colors"
        >
          <Icon
            name="chevronDown"
            size={12}
            className={cn("transition-transform", open && "rotate-180")}
          />
        </button>
      </div>

      {/*
        Animating grid-template-rows between 0fr and 1fr expands to the exact
        height of the content, with no measuring and no magic number to keep
        in sync. The panel stays mounted so the first open animates — a child
        mounted mid-transition has no starting style to move from — and
        `inert` is what keeps the collapsed rows out of the tab order and the
        accessibility tree.
      */}
      <div
        // The row that collapses. The list inside keeps its own height and is
        // merely clipped, so this is the element that actually measures zero.
        data-nav-panel={panelId}
        className={cn(
          "grid transition-[grid-template-rows] duration-150 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden min-h-0">
          <ul
            id={panelId}
            inert={!open}
            className="ml-4 pl-2 border-l border-hairline flex flex-col gap-0.5 py-1"
          >
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  // Six rows across three menus is eighteen route prefetches
                  // on every admin page load, for menus most visits never open.
                  prefetch={false}
                  className="flex items-center gap-2 rounded px-2 py-1.5 text-xs text-ink-secondary hover:bg-surface-2 hover:text-ink transition-colors"
                >
                  <Icon name={item.icon} size={12} className="shrink-0" />
                  <span className="truncate flex-1">{item.label}</span>
                  {item.hint && (
                    <span className="ml-auto shrink-0 text-[10px] text-ink-muted">
                      {item.hint}
                    </span>
                  )}
                </Link>
              </li>
            ))}
            {showAll && (
              <li className="mt-0.5 pt-1 border-t border-hairline">
                <Link
                  href={href}
                  onClick={onNavigate}
                  className="flex items-center gap-2 rounded px-2 py-1.5 text-xs text-ink-muted hover:text-accent transition-colors"
                >
                  <span className="flex-1 truncate">{allLabel ?? `All ${label.toLowerCase()}`}</span>
                  <Icon name="chevronRight" size={12} className="shrink-0" />
                </Link>
              </li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
