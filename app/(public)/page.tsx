import { Suspense } from "react";
import type { Metadata } from "next";
import { FloorCanvas } from "@/components/floor/FloorCanvas";
import { SiteShell } from "@/components/SiteShell";
import { loadLab } from "@/lib/lab/query";
import { publicLab } from "@/lib/lab/serializePublic";
import { floorProse } from "@/lib/lab/prose";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";


export async function generateMetadata(): Promise<Metadata> {
  const lab = await loadLab();
  return {
    title: lab.settings.siteTitle,
    description:
      lab.settings.tagline ||
      "A virtual rack of everything running in this homelab.",
  };
}

export default async function FloorPage() {
  // publicLab is the masking chokepoint: what it returns is what gets
  // serialised into the page, so nothing hidden is ever in the payload.
  const lab = publicLab(await loadLab());
  // Rendered here rather than in the panel: the panel is a client component and
  // the Markdown pipeline is server-only.
  const prose = await floorProse(lab);

  return (
    <SiteShell
      settings={lab.settings}
      pages={lab.pages.filter((p) => p.showInNav)}
      fullBleed
    >
      <Suspense fallback={<FloorSkeleton />}>
        <FloorCanvas
          lab={lab}
          kioskEnabled={lab.settings.kioskEnabled}
          kioskDwellMs={lab.settings.kioskDwellMs}
          kioskIdleMs={lab.settings.kioskIdleMs}
          prose={prose}
        />
      </Suspense>
    </SiteShell>
  );
}

function FloorSkeleton() {
  return (
    <div className="flex-1 rounded-lg border border-hairline bg-surface-0 flex items-center justify-center">
      <p className="text-sm text-ink-muted">Loading the rack…</p>
    </div>
  );
}
