import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pages } from "@/db/schema";
import { Markdown } from "@/components/Markdown";
import { SiteShell } from "@/components/SiteShell";
import { loadLab } from "@/lib/lab/query";
import { publicLab } from "@/lib/lab/serializePublic";
import { excerpt } from "@/lib/markdown";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";


async function getPage(slug: string) {
  const page = await db.select().from(pages).where(eq(pages.slug, slug)).get();
  // A page that is not public simply does not exist as far as a visitor is
  // concerned — a 403 would confirm that something is there.
  return page && page.isPublic ? page : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) return { title: "Not found" };

  return {
    title: page.title,
    description: page.summary || excerpt(page.bodyMarkdown),
  };
}

export default async function NotePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) notFound();

  const lab = publicLab(await loadLab());

  return (
    <SiteShell settings={lab.settings} pages={lab.pages.filter((p) => p.showInNav)}>
      <article>
        <header className="mb-6 pb-5 border-b border-hairline">
          <h1 className="text-2xl font-semibold text-ink">{page.title}</h1>
          {page.summary && (
            <p className="text-sm text-ink-muted mt-2 leading-relaxed">
              {page.summary}
            </p>
          )}
          <p className="text-[11px] text-ink-muted mt-3 font-mono">
            Updated{" "}
            {page.updatedAt.toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </p>
        </header>

        <Markdown source={page.bodyMarkdown} />
      </article>
    </SiteShell>
  );
}
