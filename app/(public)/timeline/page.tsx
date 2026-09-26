import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { snapshots } from "@/db/schema";
import { SiteShell } from "@/components/SiteShell";
import { Badge, EmptyState, SectionHeading } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { loadLab } from "@/lib/lab/query";
import { publicContent, publicLab } from "@/lib/lab/serializePublic";
import { diffLabs } from "@/lib/lab/diff";
import { labContentSchema } from "@/lib/lab/labFile";
import { excerpt } from "@/lib/markdown";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";


export const metadata: Metadata = {
  title: "Timeline",
  description: "How this homelab has changed over time.",
};

export default async function TimelinePage() {
  const lab = publicLab(await loadLab());

  const eras = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.isPublic, true))
    .orderBy(asc(snapshots.occurredAt))
    .all();

  // Each era is described against the one before it, so the page reads as a
  // history rather than a pile of snapshots. Both sides are masked first: the
  // badges count devices and the diff names them, so a private one would show
  // up here even though the floor and the era page both hide it.
  const entries = eras.map((era, i) => {
    const current = labContentSchema.safeParse(
      (era.payload as { lab?: unknown })?.lab ?? era.payload,
    );
    const previousRaw = i > 0 ? eras[i - 1]!.payload : null;
    const previous = previousRaw
      ? labContentSchema.safeParse(
          (previousRaw as { lab?: unknown })?.lab ?? previousRaw,
        )
      : null;

    if (!current.success) return { era, diff: null, deviceCount: 0 };

    const shown = publicContent(current.data, lab.settings);

    return {
      era,
      diff: diffLabs(
        previous?.success ? publicContent(previous.data, lab.settings) : null,
        shown,
      ),
      deviceCount: shown.devices.length,
    };
  });

  return (
    <SiteShell settings={lab.settings} pages={lab.pages.filter((p) => p.showInNav)}>
      <SectionHeading
        title="Evolution"
        description="Every era of this lab, oldest first. Each one is a complete record of what was racked at the time."
      />

      {entries.length === 0 ? (
        <EmptyState
          icon={<Icon name="history" size={26} />}
          title="No history recorded yet"
          description="Eras are captured from the config tool. They can be backdated, so a lab that predates V-Rack can still have its story written down."
        />
      ) : (
        <ol className="relative border-l border-hairline ml-2 flex flex-col gap-6 pl-6 py-2">
          {entries.map(({ era, diff, deviceCount }) => (
            <li key={era.id} className="relative">
              <span
                className="absolute -left-[1.68rem] top-1.5 h-2.5 w-2.5 rounded-full bg-accent ring-4 ring-surface-0"
                aria-hidden="true"
              />
              <Link
                href={`/timeline/${era.id}`}
                className="block rounded-lg border border-hairline bg-surface-1 p-4 hover:border-accent/50 transition-colors"
              >
                <div className="flex items-baseline justify-between gap-3 flex-wrap">
                  <h2 className="text-sm font-semibold text-ink">{era.label}</h2>
                  <time
                    className="text-[11px] font-mono text-ink-muted"
                    dateTime={era.occurredAt.toISOString()}
                  >
                    {era.occurredAt.toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "long",
                    })}
                  </time>
                </div>

                {era.summaryMarkdown && (
                  <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
                    {excerpt(era.summaryMarkdown, 220)}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 mt-3">
                  <Badge>{deviceCount} devices</Badge>
                  {diff && diff.summary.devicesAdded > 0 && (
                    <Badge tone="success">+{diff.summary.devicesAdded} added</Badge>
                  )}
                  {diff && diff.summary.devicesRemoved > 0 && (
                    <Badge tone="danger">
                      −{diff.summary.devicesRemoved} removed
                    </Badge>
                  )}
                  {diff && diff.summary.devicesChanged > 0 && (
                    <Badge tone="accent">
                      {diff.summary.devicesChanged} changed
                    </Badge>
                  )}
                  {/* Counted from the start beside the device figures, and
                      shown nowhere: a rack appearing is the larger event. */}
                  {diff && diff.summary.racksAdded > 0 && (
                    <Badge tone="success">
                      +{diff.summary.racksAdded}{" "}
                      {diff.summary.racksAdded === 1 ? "rack" : "racks"}
                    </Badge>
                  )}
                  {diff && diff.summary.racksRemoved > 0 && (
                    <Badge tone="danger">
                      −{diff.summary.racksRemoved}{" "}
                      {diff.summary.racksRemoved === 1 ? "rack" : "racks"}
                    </Badge>
                  )}
                </div>
              </Link>
            </li>
          ))}
          <li className="relative">
            <span
              className="absolute -left-[1.68rem] top-1.5 h-2.5 w-2.5 rounded-full bg-led-green ring-4 ring-surface-0"
              aria-hidden="true"
            />
            <Link
              href="/"
              className="block rounded-lg border border-dashed border-hairline-strong p-4 hover:border-accent/50 transition-colors"
            >
              <h2 className="text-sm font-semibold text-ink">Today</h2>
              <p className="text-xs text-ink-muted mt-1">
                The rack as it stands right now.
              </p>
            </Link>
          </li>
        </ol>
      )}
    </SiteShell>
  );
}
