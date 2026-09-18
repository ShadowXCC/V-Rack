import { NextResponse } from "next/server";
import { loadLab } from "@/lib/lab/query";
import { publicLab } from "@/lib/lab/serializePublic";
import { serializeLab } from "@/lib/lab/labFile";
import { isSetupComplete } from "@/lib/auth/guard";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";


/**
 * A read-only JSON view of the public lab.
 *
 * Useful if someone wants to pull their own rack into a dashboard, and handy as
 * a single surface to assert masking against in tests: this is exactly what the
 * pages receive, produced by the same `publicLab` chokepoint.
 */
export async function GET() {
  if (!(await isSetupComplete())) {
    return NextResponse.json(
      { error: "This instance has not been set up yet." },
      { status: 503 },
    );
  }

  const lab = publicLab(await loadLab());
  const file = serializeLab(lab, {
    includeSettings: false,
    pages: lab.pages.map((page) => ({
      id: page.id,
      slug: page.slug,
      title: page.title,
      summary: page.summary,
      bodyMarkdown: "",
      isPublic: true,
      showInNav: page.showInNav,
      sortOrder: page.sortOrder,
    })),
  });

  return NextResponse.json(
    {
      ...file,
      site: {
        title: lab.settings.siteTitle,
        tagline: lab.settings.tagline,
        owner: lab.settings.ownerName,
      },
    },
    {
      headers: {
        // Cheap for a homelab to serve, and a kiosk display polling this
        // should not hammer SQLite.
        "Cache-Control": "public, max-age=60",
      },
    },
  );
}
