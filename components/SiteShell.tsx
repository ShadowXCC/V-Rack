import * as React from "react";
import Link from "next/link";
import { PROJECT_REPO_URL } from "@/lib/env";
import type { LabSettings } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/Icon";
import { ThemeToggle } from "@/components/ThemeToggle";

/**
 * The public site chrome.
 *
 * The footer carries attribution back to the V-Rack project on every page. That
 * is a requirement of the design, and it is also how anyone who finds a
 * stranger's rack page discovers they can run one themselves.
 */

export interface NavPage {
  slug: string;
  title: string;
}

export function SiteShell({
  settings,
  pages,
  children,
  fullBleed = false,
}: {
  settings: LabSettings;
  pages: NavPage[];
  children: React.ReactNode;
  /** The floor needs the full viewport height; article pages do not. */
  fullBleed?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader settings={settings} pages={pages} />
      <main
        className={cn(
          "flex-1 w-full mx-auto px-4 sm:px-6",
          fullBleed
            ? "max-w-[1800px] py-4 flex flex-col min-h-0"
            : "max-w-4xl py-8",
        )}
      >
        {children}
      </main>
      <SiteFooter settings={settings} />
    </div>
  );
}

function SiteHeader({
  settings,
  pages,
}: {
  settings: LabSettings;
  pages: NavPage[];
}) {
  return (
    <header className="border-b border-hairline bg-surface-1/60 backdrop-blur sticky top-0 z-30">
      <div className="max-w-[1800px] mx-auto px-4 sm:px-6 h-14 flex items-center gap-4">
        <Link
          href="/"
          className="flex items-center gap-2 min-w-0 group"
          aria-label={`${settings.siteTitle} home`}
        >
          <Icon
            name="rack"
            size={18}
            className="text-accent group-hover:text-accent-strong transition-colors shrink-0"
          />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink truncate leading-tight">
              {settings.siteTitle}
            </span>
            {settings.tagline && (
              <span className="block text-[10px] text-ink-muted truncate leading-tight">
                {settings.tagline}
              </span>
            )}
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-1" aria-label="Main">
          <NavLink href="/" icon="rack">
            Rack
          </NavLink>
          <NavLink href="/topology" icon="network">
            Network
          </NavLink>
          <NavLink href="/software" icon="layers">
            Software
          </NavLink>
          <NavLink href="/stats" icon="stats">
            Stats
          </NavLink>
          <NavLink href="/timeline" icon="history">
            Timeline
          </NavLink>
          {pages.map((page) => (
            <NavLink key={page.slug} href={`/notes/${page.slug}`} icon="document">
              {page.title}
            </NavLink>
          ))}
          <ThemeToggle className="ml-1" />
        </nav>
      </div>
    </header>
  );
}

function NavLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: React.ComponentProps<typeof Icon>["name"];
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2.5 h-8 text-xs transition-colors",
        "text-ink-secondary hover:text-ink hover:bg-surface-2",
      )}
    >
      <Icon name={icon} size={13} />
      <span className="hidden sm:inline">{children}</span>
    </Link>
  );
}

function SiteFooter({ settings }: { settings: LabSettings }) {
  const projectUrl = settings.projectUrl || PROJECT_REPO_URL;

  return (
    <footer className="border-t border-hairline mt-8">
      <div className="max-w-[1800px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-ink-muted">
        <p className="min-w-0">
          {settings.ownerName ? (
            <>
              {settings.ownerUrl ? (
                <a
                  href={settings.ownerUrl}
                  className="text-ink-secondary hover:text-accent transition-colors"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {settings.ownerName}
                </a>
              ) : (
                <span className="text-ink-secondary">{settings.ownerName}</span>
              )}
              {"'s homelab"}
            </>
          ) : (
            settings.siteTitle
          )}
        </p>

        <a
          href={projectUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 hover:text-accent transition-colors ml-auto"
        >
          <Icon name="github" size={13} />
          Built with V-Rack
        </a>

        <Link
          href="/admin"
          className="hover:text-ink-secondary transition-colors"
          rel="nofollow"
        >
          Manage
        </Link>
      </div>
    </footer>
  );
}
