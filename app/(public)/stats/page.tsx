import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { BarChart, CapacityBar, Meter } from "@/components/charts/Bars";
import {
  EmptyState,
  Notice,
  Panel,
  SectionHeading,
  StatTile,
} from "@/components/ui/Primitives";
import { formatSpeed } from "@/lib/specs/common";
import { loadLab } from "@/lib/lab/query";
import { computePower } from "@/lib/lab/power";
import { computeStats } from "@/lib/lab/stats";
import { publicLab } from "@/lib/lab/serializePublic";

/**
 * Rendered per request: this reads the live lab from SQLite, so a
 * prerendered copy would serve whatever was true at build time.
 */
export const dynamic = "force-dynamic";


export const metadata: Metadata = {
  title: "Stats",
  description: "Totals and power budget for this homelab.",
};

export default async function StatsPage() {
  const lab = publicLab(await loadLab());
  const stats = computeStats(lab);
  const power = computePower(lab);

  const money = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: power.currency || "USD",
    maximumFractionDigits: 0,
  });

  return (
    <SiteShell settings={lab.settings} pages={lab.pages.filter((p) => p.showInNav)}>
      <SectionHeading
        title="Lab stats"
        description="Everything here is computed from the hardware recorded on the rack page — nothing is entered twice."
      />

      {stats.deviceCount === 0 ? (
        <EmptyState
          title="Nothing to count yet"
          description="Once there is hardware in the rack, its totals show up here."
        />
      ) : (
        <div className="flex flex-col gap-8">
          <section>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatTile label="Devices" value={stats.deviceCount} hint={`${stats.rackCount} racks`} />
              <StatTile
                label="CPU cores"
                value={stats.physicalCores}
                hint={`${stats.logicalThreads} threads · ${stats.cpuCount} CPUs`}
              />
              <StatTile label="Memory" value={stats.ramGb} unit="GB" />
              <StatTile
                label="Raw storage"
                value={stats.rawStorageTb.toFixed(1)}
                unit="TB"
              />
            </div>
          </section>

          <section className="grid lg:grid-cols-2 gap-4">
            <Panel className="p-4">
              <h2 className="text-sm font-medium text-ink mb-1">Power</h2>
              <p className="text-xs text-ink-muted mb-4 leading-relaxed">
                Idle draw is what the lab actually costs to run; peak is what the
                circuits have to survive.
              </p>
              <div className="grid grid-cols-2 gap-3 mb-4">
                <StatTile label="Idle" value={Math.round(power.idleW)} unit="W" />
                <StatTile label="Peak" value={Math.round(power.maxW)} unit="W" />
                <StatTile
                  label="Per month"
                  value={power.monthlyKwh.toFixed(0)}
                  unit="kWh"
                />
                <StatTile
                  label="Running cost"
                  value={money.format(power.monthlyCost)}
                  hint={`${money.format(power.yearlyCost)} a year`}
                />
                {/* What it cost to build, as opposed to what it costs to run.
                    Computed from the start and rendered nowhere, because no form
                    could set a price. Absent for a visitor while costs are
                    hidden, which is the default. */}
                {stats.investedCents != null && (
                  <StatTile
                    label="Invested"
                    value={money.format(stats.investedCents / 100)}
                    hint="Recorded purchase prices"
                  />
                )}
              </div>

              {power.unknownDrawDeviceIds.length > 0 && (
                <Notice tone="info">
                  {power.unknownDrawDeviceIds.length} device
                  {power.unknownDrawDeviceIds.length === 1 ? " has" : "s have"} no
                  power figures recorded, so these totals are an undercount.
                </Notice>
              )}

              {/* The sibling of the notice above, computed from the start and
                  never shown: a device that draws power with no power cable
                  recorded is a gap in the documentation, not in the lab. */}
              {power.unpoweredDeviceIds.length > 0 && (
                <Notice tone="info" className="mt-2">
                  {power.unpoweredDeviceIds.length} device
                  {power.unpoweredDeviceIds.length === 1 ? " draws" : "s draw"}{" "}
                  power with no power cable recorded, so{" "}
                  {power.unpoweredDeviceIds.length === 1 ? "it does" : "they do"}{" "}
                  not appear under any circuit below.
                </Notice>
              )}
            </Panel>

            <Panel className="p-4">
              <h2 className="text-sm font-medium text-ink mb-1">Rack capacity</h2>
              <p className="text-xs text-ink-muted mb-4 leading-relaxed">
                How full each rack is. Devices sitting on a shelf are documented
                without claiming units of their own.
              </p>
              <div className="flex flex-col gap-3">
                {stats.rackCapacity.map((rack) => (
                  <CapacityBar
                    key={rack.rackId}
                    label={rack.name}
                    used={rack.usedU}
                    total={rack.uHeight}
                    // Computed by the power roll-up from the start and read only
                    // by its own test: how hard each rack is working is the
                    // other half of how full it is.
                    detail={
                      power.perRack[rack.rackId]
                        ? `${Math.round(power.perRack[rack.rackId]!.idleW)} W idle`
                        : undefined
                    }
                  />
                ))}
              </div>
            </Panel>
          </section>

          {power.pdus.length > 0 && (
            <section>
              <h2 className="text-sm font-medium text-ink mb-1">Power circuits</h2>
              <p className="text-xs text-ink-muted mb-4 leading-relaxed max-w-prose">
                Draw is followed through each power cable to the outlet it lands
                on, then rolled up per breaker. Capacity is derated to 80% of the
                rating, which is the limit for a continuous load.
              </p>
              <div className="grid md:grid-cols-2 gap-4">
                {power.pdus.map((pdu) => (
                  <Panel key={pdu.deviceId} className="p-4">
                    <h3 className="text-xs font-medium text-ink mb-3">{pdu.name}</h3>
                    {pdu.circuits.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        No circuits defined for this unit.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {pdu.circuits.map((circuit) => (
                          <Meter
                            key={circuit.label}
                            label={circuit.label}
                            value={circuit.maxW}
                            limit={circuit.capacityW}
                            unit="W"
                            status={circuit.status}
                            detail={`${circuit.ampRating} A at ${circuit.voltage} V · ${circuit.deviceIds.length} devices`}
                          />
                        ))}
                      </div>
                    )}
                    {/* Populated from the start and read by nothing: something
                        plugged into this unit that no declared circuit accounts
                        for is missing from every figure above. */}
                    {pdu.unassignedDeviceIds.length > 0 && (
                      <p className="text-[11px] text-warning mt-3 leading-relaxed">
                        {pdu.unassignedDeviceIds.length} device
                        {pdu.unassignedDeviceIds.length === 1 ? " is" : "s are"}{" "}
                        cabled to this unit but outside any circuit it declares,
                        so {pdu.unassignedDeviceIds.length === 1 ? "it is" : "they are"}{" "}
                        not counted above.
                      </p>
                    )}
                  </Panel>
                ))}
              </div>
            </section>
          )}

          {power.poe.length > 0 && (
            <section>
              <h2 className="text-sm font-medium text-ink mb-1">PoE budgets</h2>
              <p className="text-xs text-ink-muted mb-4 leading-relaxed max-w-prose">
                What each switch would have to supply if every PoE port on it
                were in use, against the budget it declares. Derated to 80% like
                the circuits above, because a switch at its limit has nothing
                left for the next access point.
              </p>
              <div className="grid md:grid-cols-2 gap-4">
                {power.poe.map((load) => (
                  <Panel key={load.deviceId} className="p-4">
                    <Meter
                      label={load.name}
                      value={load.demandW}
                      limit={load.budgetW}
                      unit="W"
                      status={load.status}
                      detail={`${load.portCount} PoE ports · ${load.budgetW} W budget`}
                    />
                  </Panel>
                ))}
              </div>
            </section>
          )}

          <section className="grid lg:grid-cols-2 gap-4">
            <Panel className="p-4">
              <h2 className="text-sm font-medium text-ink mb-3">Storage by medium</h2>
              <BarChart
                rows={stats.storageByMedium.map((entry) => ({
                  key: entry.medium,
                  label: entry.medium.toUpperCase(),
                  value: entry.capacityTb,
                  display: `${entry.capacityTb.toFixed(1)} TB`,
                  hint: `${entry.driveCount} drives`,
                }))}
                emptyLabel="No drives recorded yet."
              />
            </Panel>

            <Panel className="p-4">
              <h2 className="text-sm font-medium text-ink mb-1">Network ports</h2>
              <p className="text-xs text-ink-muted mb-3">
                Free ports are the number that decides whether the next machine
                needs another switch.
              </p>
              <BarChart
                rows={stats.portsBySpeed.map((entry) => ({
                  key: String(entry.speedMbps ?? "unknown"),
                  label: formatSpeed(entry.speedMbps),
                  value: entry.total,
                  display: `${entry.used}/${entry.total}`,
                  hint: `${entry.free} free`,
                }))}
                emptyLabel="No ports recorded yet."
              />
            </Panel>

            <Panel className="p-4">
              <h2 className="text-sm font-medium text-ink mb-3">Hardware by type</h2>
              <BarChart
                rows={stats.deviceCountByType.map((entry) => ({
                  key: entry.slug,
                  label: entry.label,
                  value: entry.count,
                }))}
              />
            </Panel>

            <Panel className="p-4">
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <h2 className="text-sm font-medium text-ink">Software stack</h2>
                <Link
                  href="/software"
                  className="text-xs text-ink-muted hover:text-accent transition-colors"
                >
                  See it all
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <StatTile label="Hosts / OSes" value={stats.workloadCounts.hosts} />
                <StatTile label="Virtual machines" value={stats.workloadCounts.vms} />
                <StatTile label="Containers" value={stats.workloadCounts.containers} />
                <StatTile label="Services" value={stats.workloadCounts.services} />
              </div>
              {(stats.wanDownMbps > 0 || stats.wanUpMbps > 0) && (
                <p className="text-xs text-ink-muted mt-4">
                  Internet:{" "}
                  <span className="font-mono text-ink">
                    {formatSpeed(stats.wanDownMbps)} down ·{" "}
                    {formatSpeed(stats.wanUpMbps)} up
                  </span>
                  {stats.wanMonthlyCents != null && (
                    <>
                      {" · "}
                      <span className="font-mono text-ink">
                        {money.format(stats.wanMonthlyCents / 100)}
                      </span>{" "}
                      a month
                    </>
                  )}
                </p>
              )}
              {stats.cableCount > 0 && (
                <p className="text-xs text-ink-muted mt-1">
                  {stats.cableCount} cables recorded
                  {stats.cableLengthM > 0 &&
                    `, about ${stats.cableLengthM.toFixed(0)} m of it`}
                  .
                </p>
              )}
            </Panel>
          </section>
        </div>
      )}
    </SiteShell>
  );
}
