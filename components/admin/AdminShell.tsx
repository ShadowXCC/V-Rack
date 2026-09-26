"use client";

import * as React from "react";
import Link from "next/link";
import { logoutAction } from "@/lib/actions/auth";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/Icon";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { NavRecents } from "@/lib/admin/navRecents";
import { AdminNav } from "./AdminNav";

export function AdminShell({
  username,
  siteTitle,
  recents,
  children,
}: {
  username: string;
  siteTitle: string;
  recents: NavRecents;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = React.useState(false);

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      <header className="lg:hidden border-b border-hairline bg-surface-1 px-4 h-14 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-label="Toggle navigation"
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-2"
        >
          <Icon name="menu" size={18} />
        </button>
        <span className="text-sm font-semibold text-ink truncate">
          {siteTitle}
        </span>
        <ThemeToggle className="ml-auto" />
      </header>

      <aside
        className={cn(
          "lg:w-56 shrink-0 border-hairline bg-surface-1 lg:border-r",
          // A flex column, so the `mt-auto` on the footer group below has
          // something to push against: without it "Sign out" sat directly under
          // the nav rather than at the bottom of the sidebar.
          "lg:flex lg:flex-col lg:h-dvh lg:sticky lg:top-0",
          menuOpen ? "border-b" : "hidden lg:block",
        )}
      >
        <div className="hidden lg:flex items-center gap-2 px-4 h-14 border-b border-hairline">
          <Icon name="rack" size={17} className="text-accent" />
          <span className="text-sm font-semibold text-ink truncate">
            {siteTitle}
          </span>
        </div>

        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
          <AdminNav recents={recents} onNavigate={() => setMenuOpen(false)} />
        </div>

        <div className="p-2 mt-auto border-t border-hairline flex flex-col gap-0.5">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md px-2.5 h-9 text-xs text-ink-secondary hover:text-ink hover:bg-surface-2 transition-colors"
          >
            <Icon name="external" size={14} />
            View public site
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="w-full flex items-center gap-2.5 rounded-md px-2.5 h-9 text-xs text-ink-secondary hover:text-ink hover:bg-surface-2 transition-colors"
            >
              <Icon name="logout" size={14} />
              Sign out ({username})
            </button>
          </form>
          <div className="px-2.5 pt-1 hidden lg:block">
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 px-4 sm:px-6 py-6 max-w-6xl">
        {children}
      </main>
    </div>
  );
}
