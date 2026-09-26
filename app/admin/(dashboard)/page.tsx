import type { Metadata } from "next";
import Link from "next/link";
import { recentAudit } from "@/lib/auth/audit";
import { loadLab } from "@/lib/lab/query";
import { computePower } from "@/lib/lab/power";
import { computeStats } from "@/lib/lab/stats";
import { flattenDevices } from "@/lib/lab/types";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import {
  EmptyState,
  Notice,
  Panel,
  SectionHeading,
  StatTile,
} from "@/components/ui/Primitives";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminHome() {
  const lab = await loadLab();
  const stats = computeStats(lab);
  const power = computePower(lab);
  const audit = await recentAudit(8);
  const devices = flattenDevices(lab);

  if (lab.racks.length === 0 && devices.length === 0) {
    return (
      <>
        <SectionHeading
          title="Overview"
          description="Nothing has been set up yet."
        />
        <EmptyState
          icon={<Icon name="rack" size={28} />}
          title="Your lab is empty"
          description="Start by adding a rack, then drop hardware into it. You can also load the demo lab from Settings if you want something to look at first."
          action={
            <ButtonLink href="/admin/racks/new" variant="primary">
              Add your first rack
            </ButtonLink>
          }
        />
      </>
    );
  }

  return (
    <>
      <SectionHeading
        title="Overview"
        description="A quick read on the lab as it stands."
        actions={
          <ButtonLink href="/" variant="secondary">
            <Icon name="external" size={13} />
            View public site
          </ButtonLink>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatTile label="Racks" value={stats.rackCount} />
        <StatTile label="Devices" value={stats.deviceCount} />
        <StatTile
          label="Rack units used"
          value={`${stats.usedU}/${stats.totalU}`}
          hint={`${stats.totalU - stats.usedU}U free`}
        />
        <StatTile
          label="Idle draw"
          value={Math.round(power.idleW)}
          unit="W"
          hint={`≈ ${power.monthlyKwh.toFixed(0)} kWh a month`}
        />
      </div>

      {power.warnings.length > 0 && (
        <Notice tone="warning" title="Power warnings" className="mb-6">
          <ul className="list-disc pl-4 space-y-0.5">
            {power.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Notice>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        <Panel className="p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-3">
            Racks
          </h3>
          <ul className="flex flex-col gap-1.5">
            {lab.racks.map((rack) => {
              const capacity = stats.rackCapacity.find(
                (c) => c.rackId === rack.id,
              );
              return (
                <li key={rack.id}>
                  <Link
                    href={`/admin/racks/${rack.id}`}
                    className="flex items-center gap-3 rounded-md border border-hairline bg-surface-2/50 px-3 py-2 hover:border-accent/50 transition-colors"
                  >
                    <Icon name="rack" size={15} className="text-ink-muted" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-ink truncate">
                        {rack.name}
                      </span>
                      <span className="block text-[11px] text-ink-muted">
                        {rack.devices.length} devices
                        {capacity && ` · ${capacity.usedU}/${capacity.uHeight}U`}
                      </span>
                    </span>
                    {!rack.isPublic && (
                      <Icon
                        name="eyeOff"
                        size={13}
                        className="text-ink-muted"
                        title="Hidden from the public site"
                      />
                    )}
                    <Icon
                      name="chevronRight"
                      size={14}
                      className="text-ink-muted"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
          <ButtonLink href="/admin/racks" size="sm" className="mt-3 w-full justify-center">
            Manage racks
          </ButtonLink>
        </Panel>

        <Panel className="p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-3">
            Recent activity
          </h3>
          {audit.length === 0 ? (
            <p className="text-xs text-ink-muted">Nothing recorded yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {audit.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-baseline gap-2 text-xs border-b border-hairline/50 pb-1.5 last:border-0"
                >
                  <span className="font-mono text-[10px] text-ink-muted shrink-0">
                    {entry.createdAt.toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="text-ink-secondary truncate">
                    {entry.summary || entry.action}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <ButtonLink
            href="/admin/security"
            size="sm"
            className="mt-3 w-full justify-center"
          >
            Full audit log
          </ButtonLink>
        </Panel>
      </div>
    </>
  );
}
