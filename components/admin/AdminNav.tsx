"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import type { IconName } from "@/components/ui/Icon";
import type { NavRecents, NavSectionKey } from "@/lib/admin/navRecents";
import { NavSection } from "./NavSection";

/**
 * The admin sidebar's list of destinations.
 *
 * Three of them carry a submenu: what you touched most recently, or for
 * cabling, its pages. Which
 * section is open is state for the list rather than the row, because only one
 * may be open at a time — expanding a second while the first is still down
 * would push the nav around under the pointer.
 */

const NAV: {
  href: string;
  label: string;
  icon: IconName;
  section?: NavSectionKey;
  allLabel?: string;
  /** Names the submenu's toggle; "Recent …" when not given. */
  menuLabel?: string;
  /** A trailing "All …" row. Off where the menu already lists every page. */
  showAll?: boolean;
}[] = [
  { href: "/admin", label: "Overview", icon: "grid" },
  { href: "/admin/racks", label: "Racks", icon: "rack", section: "racks" },
  {
    href: "/admin/cabling",
    label: "Cabling",
    icon: "cable",
    section: "cabling",
    menuLabel: "Cabling pages",
    showAll: false,
  },
  {
    href: "/admin/software",
    label: "Software",
    icon: "layers",
    section: "software",
    allLabel: "All devices",
  },
  { href: "/admin/timeline", label: "Timeline", icon: "history" },
  { href: "/admin/pages", label: "Write-ups", icon: "document" },
  { href: "/admin/media", label: "Media", icon: "image" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
  { href: "/admin/security", label: "Security", icon: "lock" },
];

/** Opened by pointer, or pinned open by a click on the chevron. */
type OpenState = { key: NavSectionKey; sticky: boolean } | null;

const OPEN_DELAY = 120;
const CLOSE_DELAY = 220;

export function AdminNav({
  recents,
  onNavigate,
}: {
  recents: NavRecents;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState<OpenState>(null);

  /* One timer for opening and closing both. Entering a second section cancels
     the first one's pending close, so sliding along the nav can never leave
     two menus mid-flight racing each other. */
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const schedule = React.useCallback(
    (next: OpenState, delay: number) => {
      cancel();
      timer.current = setTimeout(() => setOpen(next), delay);
    },
    [cancel],
  );

  React.useEffect(() => cancel, [cancel]);

  /* Following a link closes the menu behind you — and on mobile the drawer
     with it. Every link in the nav routes through here. */
  const handleNavigate = React.useCallback(() => {
    cancel();
    setOpen(null);
    onNavigate();
  }, [cancel, onNavigate]);

  return (
    <nav
      className="p-2 flex flex-col gap-0.5"
      aria-label="Config tool"
      // Bound to the whole nav rather than each row, so crossing the gap
      // between two rows never registers as leaving at all.
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse" || open?.sticky) return;
        schedule(null, CLOSE_DELAY);
      }}
    >
      {NAV.map((item) => {
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname.startsWith(item.href);
        const key = item.section;

        return (
          <NavSection
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            active={active}
            items={key ? recents[key] : undefined}
            allLabel={item.allLabel}
            menuLabel={item.menuLabel}
            showAll={item.showAll}
            open={key !== undefined && open?.key === key}
            onOpenHover={() => {
              if (!key) {
                // Arriving at a plain link is still leaving the open one.
                if (!open?.sticky) schedule(null, CLOSE_DELAY);
                return;
              }
              // Hesitate before the first menu so passing through the nav
              // does not flash one open; swap instantly once one is down.
              schedule({ key, sticky: false }, open ? 0 : OPEN_DELAY);
            }}
            onToggle={() => {
              if (!key) return;
              cancel();
              setOpen((current) =>
                current?.key === key ? null : { key, sticky: true },
              );
            }}
            onClose={() => {
              cancel();
              setOpen(null);
            }}
            onNavigate={handleNavigate}
          />
        );
      })}
    </nav>
  );
}
