import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteShell } from "@/components/SiteShell";
import { TopologyCanvas } from "@/components/topology/TopologyCanvas";
import {
  Badge,
  EmptyState,
  Notice,
  Panel,
  SectionHeading,
} from "@/components/ui/Primitives";
import { cableTypeLabel } from "@/lib/specs/cabling";
import { formatSpeed } from "@/lib/specs/common";
import { loadLab } from "@/lib/lab/query";
import { publicLab } from "@/lib/lab/serializePublic";
import { computeTopology } from "@/lib/lab/topology";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";


export const metadata: Metadata = {
  title: "Network",
  description: "How everything in this homelab is wired together.",
};

export default async function TopologyPage() {
  const lab = publicLab(await loadLab());
  const topology = computeTopology(lab);

  const crossRack = topology.edges.filter((edge) => edge.crossesRacks);
  const saturated = topology.nodes.filter(
    (node) => node.portCount > 0 && node.freePorts === 0,
  );

  return (
    <SiteShell
      settings={lab.settings}
      pages={lab.pages.filter((p) => p.showInNav)}
      fullBleed
    >
      <SectionHeading
        title="Network"
        description="Built from the cabling recorded against each port — there is no second diagram to keep in sync. Click a node for its details, and to isolate what it talks to."
      />

      {topology.nodes.length === 0 ? (
        <EmptyState
          title="No network recorded yet"
          description="Add ports to your devices and connect them with cables, and the topology draws itself."
        />
      ) : (
        <div className="flex flex-col gap-6 min-h-0 flex-1">
          <Suspense fallback={<TopologySkeleton />}>
            <TopologyCanvas
              lab={lab}
              topology={topology}
              exportEnabled={lab.settings.topologyExportEnabled}
            />
          </Suspense>

          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 shrink-0">
            {lab.wanLinks.length > 0 && (
              <Panel className="p-4">
                <h2 className="text-sm font-medium text-ink mb-3">
                  Internet connections
                </h2>
                <ul className="flex flex-col gap-2">
                  {lab.wanLinks.map((link) => (
                    <li
                      key={link.id}
                      className="flex items-baseline justify-between gap-3 border-b border-hairline/50 pb-2 last:border-0"
                    >
                      <span className="min-w-0">
                        <span className="block text-xs text-ink truncate">
                          {link.name}
                        </span>
                        {link.provider && (
                          <span className="block text-[10px] text-ink-muted truncate">
                            {link.provider}
                          </span>
                        )}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-ink shrink-0">
                        {formatSpeed(link.downMbps)} / {formatSpeed(link.upMbps)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            <Panel className="p-4">
              <h2 className="text-sm font-medium text-ink mb-3">Links between racks</h2>
              {crossRack.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Every cable stays inside its own rack.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {crossRack.map((edge) => (
                    <li
                      key={edge.id}
                      className="flex items-baseline justify-between gap-3 border-b border-hairline/50 pb-2 last:border-0"
                    >
                      <span className="text-xs text-ink truncate min-w-0">
                        {edge.label}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <Badge>{cableTypeLabel(edge.medium)}</Badge>
                        {edge.speedMbps && (
                          <span className="text-xs font-mono text-ink-muted">
                            {edge.speedLabel}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          {saturated.length > 0 && (
            <Notice
              tone="warning"
              title="Fully patched switches"
              className="shrink-0"
            >
              {saturated.map((node) => node.label).join(", ")} — every recorded
              port is in use, so the next device needs another switch or a
              reshuffle.
            </Notice>
          )}
        </div>
      )}
    </SiteShell>
  );
}

function TopologySkeleton() {
  return (
    <div className="flex-1 min-h-[28rem] rounded-lg border border-hairline bg-surface-0 flex items-center justify-center">
      <p className="text-sm text-ink-muted">Drawing the network…</p>
    </div>
  );
}
