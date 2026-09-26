import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { snapshots } from "@/db/schema";
import { FloorCanvas } from "@/components/floor/FloorCanvas";
import { Markdown } from "@/components/Markdown";
import { SiteShell } from "@/components/SiteShell";
import { Badge, Notice, Panel } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { diffLabs, type DeviceChange } from "@/lib/lab/diff";
import { labFromContent } from "@/lib/lab/hydrate";
import { labContentSchema } from "@/lib/lab/labFile";
import { loadLab } from "@/lib/lab/query";
import { publicContent, publicLab } from "@/lib/lab/serializePublic";
import { floorProse } from "@/lib/lab/prose";
import { cn } from "@/lib/cn";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";


function contentOf(payload: unknown) {
  const parsed = labContentSchema.safeParse(
    (payload as { lab?: unknown })?.lab ?? payload,
  );
  return parsed.success ? parsed.data : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const era = await db.select().from(snapshots).where(eq(snapshots.id, id)).get();
  if (!era || !era.isPublic) return { title: "Not found" };
  return { title: era.label };
}

export default async function EraPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const era = await db.select().from(snapshots).where(eq(snapshots.id, id)).get();
  if (!era || !era.isPublic) notFound();

  const content = contentOf(era.payload);
  if (!content) notFound();

  const all = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.isPublic, true))
    .orderBy(asc(snapshots.occurredAt))
    .all();

  const index = all.findIndex((entry) => entry.id === era.id);
  const previous = index > 0 ? all[index - 1] : null;
  const next = index >= 0 && index < all.length - 1 ? all[index + 1] : null;

  const live = publicLab(await loadLab());
  // The era is rendered by the same floor component as the live lab; only the
  // data behind it differs.
  const eraLab = publicLab(labFromContent(content, live.settings));

  // "What changed" is as public as the floor above it, so it is built from the
  // masked lab rather than the raw snapshot. Diffing the payload directly would
  // name a device the floor hides, and print a hostname the policy redacts.
  // Today's policy governs the whole archive, which is what the hoster expects.
  const previousContent = previous ? contentOf(previous.payload) : null;
  const diff = diffLabs(
    previousContent ? publicContent(previousContent, live.settings) : null,
    publicContent(content, live.settings),
  );

  return (
    <SiteShell
      settings={live.settings}
      pages={live.pages.filter((p) => p.showInNav)}
      fullBleed
    >
      <div className="flex flex-col gap-4 min-h-0 flex-1">
        <header className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <Link
            href="/timeline"
            className="text-xs text-ink-muted hover:text-accent transition-colors inline-flex items-center gap-1"
          >
            <Icon name="chevronLeft" size={12} />
            Timeline
          </Link>
          <h1 className="text-lg font-semibold text-ink">{era.label}</h1>
          <time
            className="text-xs font-mono text-ink-muted"
            dateTime={era.occurredAt.toISOString()}
          >
            {era.occurredAt.toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </time>

          <div className="ml-auto flex gap-2">
            {previous && (
              <Link
                href={`/timeline/${previous.id}`}
                className="text-xs text-ink-secondary hover:text-accent transition-colors inline-flex items-center gap-1"
              >
                <Icon name="chevronLeft" size={12} />
                {previous.label}
              </Link>
            )}
            {next && (
              <Link
                href={`/timeline/${next.id}`}
                className="text-xs text-ink-secondary hover:text-accent transition-colors inline-flex items-center gap-1"
              >
                {next.label}
                <Icon name="chevronRight" size={12} />
              </Link>
            )}
          </div>
        </header>

        <Notice tone="info">
          This is the rack as it was, not as it is. It is fully explorable —
          click anything.
        </Notice>

        <div className="min-h-[28rem] flex flex-col">
          <FloorCanvas
            lab={eraLab}
            kioskEnabled={false}
            prose={await floorProse(eraLab)}
          />
        </div>

        {era.summaryMarkdown && (
          <Panel className="p-5">
            <Markdown source={era.summaryMarkdown} />
          </Panel>
        )}

        {!diff.empty && (
          <Panel className="p-5">
            <h2 className="text-sm font-semibold text-ink mb-1">
              What changed{previous ? ` since ${previous.label}` : ""}
            </h2>
            <p className="text-xs text-ink-muted mb-4">
              {previous
                ? "Compared against the previous era."
                : "The starting point of the record."}
            </p>

            {diff.racks.length > 0 && (
              <div className="mb-4">
                <h3 className="text-[10px] uppercase tracking-wider text-ink-muted mb-2">
                  Racks
                </h3>
                <ul className="flex flex-col gap-1">
                  {diff.racks.map((change) => (
                    <li key={`${change.kind}-${change.id}`}>
                      <ChangeRow
                        kind={change.kind}
                        name={change.name}
                        fields={change.fields}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {diff.devices.length > 0 && (
              <div>
                <h3 className="text-[10px] uppercase tracking-wider text-ink-muted mb-2">
                  Hardware
                </h3>
                <ul className="flex flex-col gap-1">
                  {diff.devices.map((change: DeviceChange) => (
                    <li key={`${change.kind}-${change.id}`}>
                      <ChangeRow
                        kind={change.kind}
                        name={change.name}
                        detail={change.rackName}
                        fields={change.fields}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        )}
      </div>
    </SiteShell>
  );
}

const KIND_STYLE = {
  added: { label: "Added", tone: "success" as const, sign: "+" },
  removed: { label: "Removed", tone: "danger" as const, sign: "−" },
  changed: { label: "Changed", tone: "accent" as const, sign: "~" },
};

function ChangeRow({
  kind,
  name,
  detail,
  fields,
}: {
  kind: "added" | "removed" | "changed";
  name: string;
  detail?: string | null;
  fields: { field: string; from: string; to: string }[];
}) {
  const style = KIND_STYLE[kind];

  return (
    <div className="rounded border border-hairline bg-surface-2/40 px-2.5 py-2">
      <div className="flex items-center gap-2 flex-wrap">
        {/* The word, not just the colour — this list has to survive greyscale. */}
        <Badge tone={style.tone}>
          <span aria-hidden="true">{style.sign}</span>
          {style.label}
        </Badge>
        <span className="text-xs text-ink">{name}</span>
        {detail && (
          <span className="text-[10px] text-ink-muted">in {detail}</span>
        )}
      </div>
      {fields.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-0.5">
          {fields.map((field) => (
            <li
              key={field.field}
              className="text-[10px] text-ink-muted flex items-baseline gap-1.5 flex-wrap"
            >
              <span className="text-ink-secondary">{field.field}:</span>
              <span className={cn("font-mono line-through opacity-60")}>
                {field.from}
              </span>
              <Icon name="chevronRight" size={9} />
              <span className="font-mono text-ink">{field.to}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
