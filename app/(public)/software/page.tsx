import type { Metadata } from "next";
import { SiteShell } from "@/components/SiteShell";
import { WorkloadTree } from "@/components/software/WorkloadTree";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import {
  EmptyState,
  Panel,
  SectionHeading,
  StatTile,
} from "@/components/ui/Primitives";
import { loadLab } from "@/lib/lab/query";
import { publicLab } from "@/lib/lab/serializePublic";
import { computeStats } from "@/lib/lab/stats";
import { flattenDevices } from "@/lib/lab/types";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Software",
  description:
    "Every operating system, hypervisor, virtual machine and service running in this homelab.",
};

export default async function SoftwarePage() {
  // Masked before anything reads it: private workloads are gone by this point,
  // and versions and URLs are redacted if the visibility policy says so.
  const lab = publicLab(await loadLab());
  const stats = computeStats(lab);
  const devices = flattenDevices(lab).filter((d) => d.workloads.length > 0);
  const rackName = (id: string | null) =>
    lab.racks.find((r) => r.id === id)?.name ?? "Not in a rack";

  return (
    <SiteShell settings={lab.settings} pages={lab.pages.filter((p) => p.showInNav)}>
      <SectionHeading
        title="Software"
        description="What actually runs on the hardware — each machine's stack, nested the way it runs: hypervisor, virtual machines, container runtime, services."
      />

      {devices.length === 0 ? (
        <EmptyState
          icon={<Icon name="layers" size={26} />}
          title="No software recorded yet"
          description="Once the operating systems, virtual machines and services running on this hardware are documented, the whole stack shows up here."
        />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatTile label="Hosts / OSes" value={stats.workloadCounts.hosts} />
            <StatTile label="Virtual machines" value={stats.workloadCounts.vms} />
            <StatTile label="Containers" value={stats.workloadCounts.containers} />
            <StatTile label="Services" value={stats.workloadCounts.services} />
          </div>

          {/* Devices keep their rack order, so a machine sits in the same
              relative place here as on the rack and topology pages. */}
          <div className="grid md:grid-cols-2 gap-4">
            {devices.map((device) => (
              <Panel key={device.id} className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Icon
                    name={iconForDeviceType(device.typeSlug)}
                    size={14}
                    className="text-ink-muted shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="text-sm font-medium text-ink truncate">
                      {device.name}
                    </h2>
                    <p className="text-[10px] text-ink-muted truncate">
                      {rackName(device.rackId)}
                    </p>
                  </div>
                </div>
                <WorkloadTree workloads={device.workloads} />
              </Panel>
            ))}
          </div>
        </div>
      )}
    </SiteShell>
  );
}
