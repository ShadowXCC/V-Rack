"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/lib/actions/auth";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ThemeToggle } from "@/components/ThemeToggle";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/admin", label: "Overview", icon: "grid" },
  { href: "/admin/racks", label: "Racks", icon: "rack" },
  { href: "/admin/network", label: "Network", icon: "network" },
  { href: "/admin/software", label: "Software", icon: "layers" },
  { href: "/admin/timeline", label: "Timeline", icon: "history" },
  { href: "/admin/pages", label: "Write-ups", icon: "document" },
  { href: "/admin/media", label: "Media", icon: "image" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
  { href: "/admin/security", label: "Security", icon: "lock" },
];

export function AdminShell({
  username,
  siteTitle,
  children,
}: {
  username: string;
  siteTitle: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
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
          menuOpen ? "border-b" : "hidden lg:block",
        )}
      >
        <div className="hidden lg:flex items-center gap-2 px-4 h-14 border-b border-hairline">
          <Icon name="rack" size={17} className="text-accent" />
          <span className="text-sm font-semibold text-ink truncate">
            {siteTitle}
          </span>
        </div>

        <nav className="p-2 flex flex-col gap-0.5" aria-label="Config tool">
          {NAV.map((item) => {
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 h-9 text-xs transition-colors",
                  active
                    ? "bg-accent/12 text-accent font-medium"
                    : "text-ink-secondary hover:text-ink hover:bg-surface-2",
                )}
              >
                <Icon name={item.icon} size={14} />
                {item.label}
              </Link>
            );
          })}
        </nav>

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
