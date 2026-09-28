"use client";

import * as React from "react";
import { deviceType, hostingOf } from "@/lib/specs/deviceTypes";
import { MOUNT_WIDTH_LABELS, asMountWidth } from "@/lib/specs/mountWidth";
import {
  rackFormFactor,
  MOUNTING_HARDWARE_LABELS,
  MOUNTING_HOLE_LABELS,
  RACK_FRAME_STYLE_LABELS,
} from "@/lib/specs/rackTypes";
import {
  formatSpeed,
  pcieBandwidthGbps,
  totalRamGb,
  totalStorageTb,
} from "@/lib/specs/common";
import { usedUnits } from "@/lib/editor/occupancy";
import type { WanLink } from "@/db/schema";
import type { LabCable, LabDevice, LabRack } from "@/lib/lab/types";
import { adapterLabel, cableTypeLabel, portKindLabel } from "@/lib/specs/cabling";
import { cn } from "@/lib/cn";
import { WorkloadTree } from "@/components/software/WorkloadTree";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Badge, SpecList, SpecRow } from "@/components/ui/Primitives";

/**
 * The panel that opens when something in a rack is clicked.
 *
 * It is the payoff for all the data entry, so it is organised the way someone
 * would actually ask about a machine: what is it, what is it made of, what is
 * running on it, and what is it plugged into.
 */

export interface DetailPanelProps {
  device: LabDevice | null;
  rack: LabRack | null;
  /** Only the network map selects one of these; the floor does not draw them. */
  wanLink?: WanLink | null;
  cables: LabCable[];
  rackOf: (deviceId: string) => LabRack | null;
  /** The device carrying this one — a shelf under it, or a board beneath it. */
  hostOf: (deviceId: string) => LabDevice | null;
  /** Resolves a WAN link's handoff port back to the device it lands on. */
  deviceForPort?: (portId: string) => LabDevice | null;
  /** The zone a rack belongs to, already resolved from its id. */
  zoneOf?: (rack: LabRack) => { name: string; description: string } | null;
  /** Rendered Markdown for rack purposes and device notes, keyed by id. */
  prose?: Record<string, string>;
  onClose: () => void;
  onSelectDevice: (deviceId: string) => void;
}

export function DetailPanel({
  device,
  rack,
  wanLink = null,
  cables,
  rackOf,
  hostOf,
  deviceForPort,
  zoneOf,
  prose,
  onClose,
  onSelectDevice,
}: DetailPanelProps) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  // Moving focus into the panel is what makes this usable from the keyboard:
  // activating a device and then tabbing should land you in its details, not
  // back at the top of the rack.
  React.useEffect(() => {
    if (device || rack || wanLink) headingRef.current?.focus();
  }, [device, rack, wanLink]);

  React.useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!device && !rack && !wanLink) return null;

  const title = device ? device.name : rack ? rack.name : wanLink!.name;
  const subtitle = device
    ? [device.vendor, device.model].filter(Boolean).join(" ") ||
      deviceType(device.typeSlug).label
    : rack
      ? [rack.vendor, rack.model].filter(Boolean).join(" ") ||
        rackFormFactor(rack.formFactor).label
      : "Internet connection";

  return (
    <aside
      className={cn(
        "vr-panel rounded-lg flex flex-col min-h-0 overflow-hidden",
        "w-full lg:w-[22rem] xl:w-[26rem] shrink-0",
      )}
      aria-label={`${title} details`}
    >
      <header className="flex items-start gap-2 px-4 py-3 border-b border-hairline shrink-0">
        <div className="min-w-0 flex-1">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-sm font-semibold text-ink outline-none truncate"
          >
            {title}
          </h2>
          <p className="text-[11px] text-ink-muted mt-0.5 truncate">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="rounded p-1 text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors"
        >
          <Icon name="close" size={16} />
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-5">
        {device ? (
          <DeviceDetails
            device={device}
            prose={prose?.[device.id]}
            cables={cables}
            rackOf={rackOf}
            hostOf={hostOf}
            onSelectDevice={onSelectDevice}
          />
        ) : rack ? (
          <RackDetails
            rack={rack}
            zone={zoneOf?.(rack) ?? null}
            prose={prose?.[rack.id]}
            onSelectDevice={onSelectDevice}
          />
        ) : (
          <WanDetails
            link={wanLink!}
            deviceForPort={deviceForPort}
            onSelectDevice={onSelectDevice}
          />
        )}
      </div>
    </aside>
  );
}

/* -------------------------------------------------------------------------- */
/* Device                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * A Markdown field, rendered.
 *
 * `html` has already been through the sanitising pipeline in `lib/markdown.ts`,
 * which is why setting it here is safe. The fallback keeps the admin's own
 * preview honest: that side renders the panel without a server pass, and plain
 * text is a truthful degradation rather than a blank space.
 */
function Prose({ html, fallback }: { html?: string; fallback: string }) {
  if (html) {
    return (
      <div
        className="vr-prose text-xs text-ink-secondary leading-relaxed"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  if (!fallback.trim()) return null;
  return (
    <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">
      {fallback}
    </p>
  );
}

/** A stored date as something readable, in the viewer's own locale. */
function formatDate(value: Date | null): string | null {
  if (!value) return null;
  return value.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function DeviceDetails({
  device,
  prose,
  cables,
  rackOf,
  hostOf,
  onSelectDevice,
}: {
  device: LabDevice;
  /** This device's note, already rendered. */
  prose?: string;
  cables: LabCable[];
  rackOf: (deviceId: string) => LabRack | null;
  hostOf: (deviceId: string) => LabDevice | null;
  onSelectDevice: (deviceId: string) => void;
}) {
  const type = deviceType(device.typeSlug);
  const connections = cables.filter(
    (c) => c.a.deviceId === device.id || c.b.deviceId === device.id,
  );

  const host = hostOf(device.id);
  const hostHosting = host ? hostingOf(host.typeSlug) : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge hue={type.hue}>
          <Icon name={iconForDeviceType(device.typeSlug)} size={11} />
          {type.label}
        </Badge>
        {device.uStart != null && (
          <Badge>
            U{device.uStart}
            {device.uHeight > 1 && `–${device.uStart + device.uHeight - 1}`}
          </Badge>
        )}
        {device.status !== "active" && (
          <Badge tone={device.status === "retired" ? "danger" : "warning"}>
            {device.status}
          </Badge>
        )}
        {device.face !== "both" && <Badge>{device.face} face</Badge>}
        {/* Only worth the space when it is a real constraint: "any width" is
            the answer for most of what is not on rails, and saying so about
            every Pi would drown the badges that mean something. */}
        {asMountWidth(device.mountWidth) !== "any" && (
          <Badge>{MOUNT_WIDTH_LABELS[asMountWidth(device.mountWidth)]}</Badge>
        )}
      </div>

      {/* Which way round this sits. A child's panel used to say nothing at all
          about what was carrying it, which left the relation legible from only
          one side. */}
      {host && (
        <button
          type="button"
          onClick={() => onSelectDevice(host.id)}
          className="w-full flex items-center gap-2 rounded border border-hairline bg-surface-2/60 px-2 py-1.5 text-left hover:border-accent/50 transition-colors"
        >
          <Icon
            name={iconForDeviceType(host.typeSlug)}
            size={13}
            className="text-ink-muted shrink-0"
          />
          <span className="text-xs text-ink-secondary">
            {hostHosting?.relation === "on" ? "Sitting on" : "Mounted on"}{" "}
            <span className="text-ink">{host.name}</span>
          </span>
        </button>
      )}

      {device.imageId && (
        <figure className="relative w-full overflow-hidden rounded-md border border-hairline bg-surface-2 aspect-4/3">
          {/* eslint-disable-next-line @next/next/no-img-element -- served from
              this instance's own upload route; the optimiser adds nothing. */}
          <img
            src={`/api/media/${device.imageId}/large`}
            alt={`Photograph of ${device.name}`}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </figure>
      )}

      <Prose html={prose} fallback={device.notesMarkdown} />

      <Section title="Identity">
        <SpecList>
          <SpecRow label="Hostname" value={device.hostname} />
          <SpecRow label="IP address" value={device.primaryIp} />
          <SpecRow label="MAC" value={device.macAddress} />
          <SpecRow label="Serial" value={device.serialNumber} />
          <SpecRow label="Asset tag" value={device.assetTag} />
          <SpecRow label="Firmware" value={device.firmwareVersion} />
          <SpecRow
            label="Power"
            value={
              device.powerIdleW || device.powerMaxW
                ? `${device.powerIdleW ?? "?"} W idle · ${device.powerMaxW ?? "?"} W max`
                : null
            }
          />
        </SpecList>
      </Section>

      {/* Masked out for visitors by default, so these rows simply vanish rather
          than needing a second check here. */}
      {(device.purchasedAt || device.warrantyUntil) && (
        <Section title="Ownership">
          <SpecList>
            <SpecRow label="Bought" value={formatDate(device.purchasedAt)} />
            <SpecRow
              label="Warranty until"
              value={formatDate(device.warrantyUntil)}
            />
          </SpecList>
        </Section>
      )}

      <SpecsSection device={device} />

      {device.workloads.length > 0 && (
        <Section title="Running on it">
          <WorkloadTree workloads={device.workloads} />
        </Section>
      )}

      {connections.length > 0 && (
        <Section title={`Connections (${connections.length})`}>
          <ul className="flex flex-col gap-1">
            {connections.map((cable) => {
              const isA = cable.a.deviceId === device.id;
              const near = isA ? cable.a : cable.b;
              const far = isA ? cable.b : cable.a;
              const farRack = rackOf(far.deviceId);

              return (
                <li key={cable.id}>
                  <button
                    type="button"
                    onClick={() => onSelectDevice(far.deviceId)}
                    className="w-full text-left rounded border border-hairline bg-surface-2/60 px-2 py-1.5 hover:border-accent/50 transition-colors"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-ink-muted truncate">
                        {near.portLabel}
                      </span>
                      <Icon
                        name="chevronRight"
                        size={11}
                        className="text-ink-muted shrink-0"
                      />
                      <span className="text-[11px] text-ink truncate flex-1 text-right">
                        {far.deviceName}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 mt-1 text-[10px] text-ink-muted">
                      <span className="uppercase tracking-wide">
                        {cableTypeLabel(cable.medium)}
                      </span>
                      {[cable.aAdapter, cable.bAdapter].filter(Boolean).map((adapter) => (
                        <span key={adapter}>+ {adapterLabel(adapter)}</span>
                      ))}
                      {cable.negotiatedSpeedMbps && (
                        <span className="font-mono">
                          {formatSpeed(cable.negotiatedSpeedMbps)}
                        </span>
                      )}
                      {farRack && <span className="truncate">· {farRack.name}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {device.children.length > 0 && (
        <Section
          title={`${hostingOf(device.typeSlug)?.childrenHeading ?? "Carried by it"} (${device.children.length})`}
        >
          <ul className="flex flex-col gap-1">
            {device.children.map((child) => (
              <li key={child.id}>
                <button
                  type="button"
                  onClick={() => onSelectDevice(child.id)}
                  className="w-full flex items-center gap-2 rounded border border-hairline bg-surface-2/60 px-2 py-1.5 text-left hover:border-accent/50 transition-colors"
                >
                  <Icon
                    name={iconForDeviceType(child.typeSlug)}
                    size={13}
                    className="text-ink-muted"
                  />
                  <span className="text-xs text-ink truncate">{child.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {device.managementUrl && (
        <a
          href={device.managementUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 text-xs text-accent hover:underline"
        >
          <Icon name="external" size={12} />
          Management interface
        </a>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Specs, per kind                                                            */
/* -------------------------------------------------------------------------- */

function SpecsSection({ device }: { device: LabDevice }) {
  const specs = device.specs;

  if (specs.kind === "compute") {
    const ramGb = totalRamGb(specs.ram);
    const storageTb = totalStorageTb(specs.storage);

    return (
      <>
        {specs.cpu && (
          <Section title="CPU">
            <SpecList>
              <SpecRow
                label="Model"
                value={
                  specs.cpu.count && specs.cpu.count > 1
                    ? `${specs.cpu.count} × ${specs.cpu.name ?? "—"}`
                    : specs.cpu.name
                }
                mono={false}
              />
              <SpecRow
                label="Cores / threads"
                value={
                  specs.cpu.cores
                    ? `${specs.cpu.cores * (specs.cpu.count ?? 1)} / ${
                        (specs.cpu.threads ?? specs.cpu.cores) *
                        (specs.cpu.count ?? 1)
                      }`
                    : null
                }
              />
              <SpecRow
                label="Clock"
                value={
                  specs.cpu.baseClockGhz
                    ? `${specs.cpu.baseClockGhz} GHz${
                        specs.cpu.boostClockGhz
                          ? ` → ${specs.cpu.boostClockGhz} GHz`
                          : ""
                      }`
                    : null
                }
              />
              <SpecRow label="Socket" value={specs.cpu.socket} />
              <SpecRow
                label="TDP"
                value={specs.cpu.tdpW ? `${specs.cpu.tdpW} W` : null}
              />
            </SpecList>
          </Section>
        )}

        {specs.ram && specs.ram.length > 0 && (
          <Section title={`Memory · ${ramGb} GB`}>
            {specs.ram.map((module, i) => (
              <SpecList key={i} className={i > 0 ? "mt-2" : undefined}>
                <SpecRow
                  label="Configuration"
                  value={
                    module.moduleCount && module.gbPerModule
                      ? `${module.moduleCount} × ${module.gbPerModule} GB`
                      : null
                  }
                />
                <SpecRow
                  label="Type"
                  value={[
                    module.type?.toUpperCase(),
                    module.speedMts ? `${module.speedMts} MT/s` : null,
                    module.ecc ? "ECC" : null,
                    module.registered ? "Registered" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
                <SpecRow label="Channels" value={module.channels} />
                <SpecRow label="Part number" value={module.partNumber} />
              </SpecList>
            ))}
          </Section>
        )}

        {specs.storage && specs.storage.length > 0 && (
          <Section
            title={`Storage${storageTb ? ` · ${round(storageTb)} TB raw` : ""}`}
          >
            {specs.storage.map((entry, i) => (
              <SpecList key={i} className={i > 0 ? "mt-2" : undefined}>
                <SpecRow
                  label={entry.label || `Group ${i + 1}`}
                  value={
                    entry.count && entry.capacityTb
                      ? `${entry.count} × ${entry.capacityTb} TB`
                      : entry.count
                        ? `${entry.count} drives`
                        : null
                  }
                />
                <SpecRow
                  label="Interface"
                  value={[
                    entry.protocol?.toUpperCase(),
                    entry.medium?.toUpperCase(),
                    entry.formFactor,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
                <SpecRow label="Layout" value={entry.arrangement} />
                <SpecRow label="Model" value={entry.model} mono={false} />
              </SpecList>
            ))}
          </Section>
        )}

        {specs.pcie && specs.pcie.length > 0 && (
          <Section title="Expansion cards">
            {specs.pcie.map((card, i) => {
              const bandwidth = pcieBandwidthGbps(card);
              return (
                <SpecList key={i} className={i > 0 ? "mt-2" : undefined}>
                  <SpecRow label="Card" value={card.name} mono={false} />
                  <SpecRow label="Type" value={card.kind?.toUpperCase()} />
                  <SpecRow
                    label="Link"
                    value={
                      card.generation && card.lanes
                        ? `PCIe ${card.generation.replace("_", ".")} ×${card.lanes}`
                        : null
                    }
                  />
                  {/* Bandwidth is computed from generation and lanes, never
                      stored, so it cannot drift from the two values above. */}
                  <SpecRow
                    label="Bandwidth"
                    value={bandwidth ? `${bandwidth} GB/s` : null}
                  />
                  <SpecRow
                    label="VRAM"
                    value={card.vramGb ? `${card.vramGb} GB` : null}
                  />
                  <SpecRow
                    label="Ports"
                    value={
                      card.portKind && card.portCount
                        ? `${card.portCount} × ${portKindLabel(card.portKind)}${
                            card.portSpeedMbps
                              ? ` · ${formatSpeed(card.portSpeedMbps)}`
                              : ""
                          }`
                        : null
                    }
                  />
                </SpecList>
              );
            })}
          </Section>
        )}

        {(specs.psu || specs.cooler || specs.motherboard) && (
          <Section title="Build">
            <SpecList>
              <SpecRow label="Motherboard" value={specs.motherboard} mono={false} />
              <SpecRow
                label="PSU"
                value={
                  specs.psu?.wattage
                    ? `${specs.psu.count && specs.psu.count > 1 ? `${specs.psu.count} × ` : ""}${specs.psu.wattage} W${specs.psu.redundant ? " redundant" : ""}`
                    : specs.psu?.name
                }
                mono={false}
              />
              <SpecRow label="Efficiency" value={specs.psu?.efficiency} mono={false} />
              <SpecRow
                label="Cooler"
                value={specs.cooler?.name ?? specs.cooler?.kind}
                mono={false}
              />
              <SpecRow label="Chassis" value={specs.chassis} mono={false} />
              <SpecRow label="BMC" value={specs.bmc} mono={false} />
            </SpecList>
          </Section>
        )}
      </>
    );
  }

  if (specs.kind === "network") {
    return (
      <Section title="Networking">
        <SpecList>
          <SpecRow label="Management" value={specs.managed?.toUpperCase()} />
          <SpecRow
            label="Switching capacity"
            value={
              specs.switchingCapacityGbps
                ? `${specs.switchingCapacityGbps} Gbps`
                : null
            }
          />
          <SpecRow
            label="PoE budget"
            value={specs.poeBudgetW ? `${specs.poeBudgetW} W` : null}
          />
          <SpecRow label="Firmware" value={specs.firmware} />
          <SpecRow
            label="Wi-Fi"
            value={specs.wifiStandards?.filter(Boolean).join(", ")}
            mono={false}
          />
          <SpecRow
            label="Forwarding rate"
            value={
              specs.forwardingRateMpps ? `${specs.forwardingRateMpps} Mpps` : null
            }
          />
          <SpecRow label="Antennas" value={specs.antennaCount} />
          <SpecRow label="Fanless" value={specs.fanless ? "Yes" : null} />
          <SpecRow label="Stackable" value={specs.stackable ? "Yes" : null} />
        </SpecList>
        {specs.ports && specs.ports.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {specs.ports.map((group, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-2 text-[11px] rounded bg-surface-2/60 px-2 py-1"
              >
                <span className="text-ink-secondary truncate">
                  {group.label || group.kind}
                </span>
                <span className="font-mono text-ink shrink-0">
                  {group.count} × {formatSpeed(group.speedMbps)}
                  {group.poe && group.poe !== "none" && (
                    <span className="text-led-amber"> PoE</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    );
  }

  if (specs.kind === "pdu") {
    return (
      <Section title="Power distribution">
        <SpecList>
          <SpecRow label="Style" value={specs.style} />
          <SpecRow
            label="Input"
            value={specs.inputVoltage ? `${specs.inputVoltage} V` : null}
          />
          <SpecRow label="Surge protection" value={specs.surgeProtection ? "Yes" : null} />
        </SpecList>
        {specs.circuits?.map((circuit, i) => (
          <SpecList key={i} className="mt-2">
            <SpecRow
              label={circuit.label || `Circuit ${i + 1}`}
              value={`${circuit.outletCount} outlets · ${circuit.ampRating} A`}
            />
          </SpecList>
        ))}
      </Section>
    );
  }

  if (specs.kind === "disk-shelf") {
    return (
      <Section title="Disk shelf">
        <SpecList>
          <SpecRow label="Bays" value={specs.bayCount} />
          <SpecRow label="Bay size" value={specs.bayFormFactor} />
          <SpecRow label="Interface" value={specs.interface} mono={false} />
          <SpecRow label="Expanders" value={specs.expanderModules} />
          <SpecRow
            label="Populated"
            value={
              specs.populated?.length
                ? `${round(totalStorageTb(specs.populated))} TB`
                : null
            }
          />
        </SpecList>
      </Section>
    );
  }

  if (specs.kind === "cloud") {
    return (
      <Section title="Cloud service">
        <SpecList>
          <SpecRow label="Provider" value={specs.provider} mono={false} />
          <SpecRow label="Region" value={specs.region} />
          <SpecRow label="Plan" value={specs.plan} mono={false} />
          <SpecRow label="vCPU" value={specs.vcpu} />
          <SpecRow label="Memory" value={specs.ramGb ? `${specs.ramGb} GB` : null} />
          <SpecRow
            label="Storage"
            value={specs.storageGb ? `${specs.storageGb} GB` : null}
          />
          <SpecRow
            label="Monthly cost"
            value={
              specs.monthlyCostCents != null
                ? `${(specs.monthlyCostCents / 100).toFixed(2)}`
                : null
            }
          />
          <SpecRow
            label="Public address"
            value={specs.publicIp ? "Yes" : null}
          />
        </SpecList>
        {specs.purpose && (
          <p className="mt-2 text-xs text-ink-secondary leading-relaxed">
            {specs.purpose}
          </p>
        )}
      </Section>
    );
  }

  if (specs.kind === "ups") {
    return (
      <Section title="UPS">
        <SpecList>
          <SpecRow label="Capacity" value={specs.capacityVa ? `${specs.capacityVa} VA` : null} />
          <SpecRow label="Output" value={specs.capacityW ? `${specs.capacityW} W` : null} />
          <SpecRow label="Topology" value={specs.topology} />
          <SpecRow label="Batteries" value={specs.batteryCount} />
          <SpecRow
            label="Batteries fitted"
            value={specs.batteryInstalledAt}
            mono={false}
          />
          <SpecRow label="Outlets" value={specs.outletCount} />
          <SpecRow
            label="Management card"
            value={specs.networkCard ? "Yes" : null}
          />
        </SpecList>
      </Section>
    );
  }

  if (specs.kind === "patch-panel") {
    return (
      <Section title="Patch panel">
        <SpecList>
          <SpecRow label="Style" value={specs.style} />
          <SpecRow label="Positions" value={specs.portCount} />
          <SpecRow label="Category" value={specs.category} />
          <SpecRow label="Shielded" value={specs.shielded ? "Yes" : null} />
        </SpecList>
        {specs.keystones && specs.keystones.length > 0 && (
          <ul className="mt-2 grid grid-cols-2 gap-1">
            {specs.keystones.map((k) => (
              <li
                key={k.position}
                className="text-[10px] rounded bg-surface-2/60 px-1.5 py-1 flex gap-1.5"
              >
                <span className="font-mono text-ink-muted">{k.position}</span>
                <span className="truncate text-ink-secondary">
                  {k.label || k.kind || "—"}
                  {k.destination ? ` → ${k.destination}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    );
  }

  if (specs.kind === "monitor") {
    return (
      <Section title="Display">
        <SpecList>
          <SpecRow label="Size" value={specs.sizeInches ? `${specs.sizeInches}"` : null} />
          <SpecRow label="Resolution" value={specs.resolution} />
          <SpecRow label="Refresh" value={specs.refreshHz ? `${specs.refreshHz} Hz` : null} />
          <SpecRow label="Panel" value={specs.panelType} mono={false} />
          <SpecRow label="Mount" value={specs.mount} />
          <SpecRow
            label="Touchscreen"
            value={specs.touchscreen ? "Yes" : null}
          />
        </SpecList>
      </Section>
    );
  }

  if (specs.kind === "kvm") {
    return (
      <Section title="KVM">
        <SpecList>
          <SpecRow label="Style" value={specs.style} />
          <SpecRow label="Ports" value={specs.portCount} />
          <SpecRow label="Max resolution" value={specs.maxResolution} />
          <SpecRow label="Networked" value={specs.networked ? "Yes" : null} />
          <SpecRow
            label="Integrated display"
            value={specs.hasIntegratedDisplay ? "Yes" : null}
          />
        </SpecList>
      </Section>
    );
  }

  if (specs.kind === "shelf") {
    return (
      <Section title="Shelf">
        <SpecList>
          <SpecRow label="Style" value={specs.style} />
          <SpecRow label="Depth" value={specs.depthMm ? `${specs.depthMm} mm` : null} />
          <SpecRow label="Max load" value={specs.maxLoadKg ? `${specs.maxLoadKg} kg` : null} />
          <SpecRow
            label="Shares its unit"
            value={specs.sharesUnit === false ? "No" : "Yes"}
          />
        </SpecList>
      </Section>
    );
  }

  if (specs.kind === "generic" && specs.fields?.length) {
    return (
      <Section title="Details">
        <SpecList>
          {specs.fields.map((field, i) => (
            <SpecRow
              key={i}
              label={field.label}
              value={field.value}
              mono={field.mono ?? false}
            />
          ))}
        </SpecList>
      </Section>
    );
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* Internet connection                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The network map starts at the internet, so its top row is made of WAN links
 * rather than devices. They are the one thing on that view with no rack, no
 * ports and no specs, so they get their own short panel instead of being bent
 * into the device shape.
 */
function WanDetails({
  link,
  deviceForPort,
  onSelectDevice,
}: {
  link: WanLink;
  deviceForPort?: (portId: string) => LabDevice | null;
  onSelectDevice: (deviceId: string) => void;
}) {
  const handoff =
    link.handoffPortId && deviceForPort ? deviceForPort(link.handoffPortId) : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="accent">
          <Icon name="cloud" size={11} />
          Internet
        </Badge>
        {link.staticIp && <Badge>Static IP</Badge>}
      </div>

      {link.notes && (
        <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">
          {link.notes}
        </p>
      )}

      <Section title="Service">
        <SpecList>
          <SpecRow label="Provider" value={link.provider} mono={false} />
          <SpecRow label="Download" value={formatSpeed(link.downMbps)} />
          <SpecRow label="Upload" value={formatSpeed(link.upMbps)} />
          <SpecRow label="Medium" value={cableTypeLabel(link.medium)} mono={false} />
        </SpecList>
      </Section>

      {handoff && (
        <Section title="Hands off to">
          <button
            type="button"
            onClick={() => onSelectDevice(handoff.id)}
            className="w-full flex items-center gap-2 rounded border border-hairline bg-surface-2/60 px-2 py-1.5 text-left hover:border-accent/50 transition-colors"
          >
            <Icon
              name={iconForDeviceType(handoff.typeSlug)}
              size={13}
              className="text-ink-muted shrink-0"
            />
            <span className="text-xs text-ink truncate">{handoff.name}</span>
          </button>
        </Section>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Rack                                                                       */
/* -------------------------------------------------------------------------- */

function RackDetails({
  rack,
  zone,
  prose,
  onSelectDevice,
}: {
  rack: LabRack;
  zone: { name: string; description: string } | null;
  /** This rack's purpose, already rendered. */
  prose?: string;
  onSelectDevice: (id: string) => void;
}) {
  const form = rackFormFactor(rack.formFactor);
  const used = usedUnits(rack, rack.devices);

  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {/* A rack has rails and a capacity; a location is somewhere things
            are, with neither. Saying which up front stops the missing unit
            count reading as an omission. */}
        <Badge tone={form.kind === "rack" ? "accent" : "neutral"}>
          {form.label}
        </Badge>
        {form.kind === "rack" && <Badge>{rack.uHeight}U</Badge>}
        <Badge>{rack.devices.length} devices</Badge>
        {zone && <Badge tone="accent">{zone.name}</Badge>}
      </div>

      {zone?.description && (
        <p className="text-xs text-ink-muted leading-relaxed">
          {zone.description}
        </p>
      )}

      {rack.imageId && (
        <figure className="relative w-full overflow-hidden rounded-md border border-hairline bg-surface-2 aspect-4/3">
          {/* eslint-disable-next-line @next/next/no-img-element -- served from
              this instance's own upload route; the optimiser adds nothing. */}
          <img
            src={`/api/media/${rack.imageId}/large`}
            alt={`${rack.name}`}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </figure>
      )}

      <Prose html={prose} fallback={rack.purposeMarkdown} />

      <Section title="Specification">
        <SpecList>
          <SpecRow label="Form factor" value={form.label} mono={false} />
          <SpecRow
            label="Make"
            value={[rack.vendor, rack.model].filter(Boolean).join(" ")}
            mono={false}
          />
          <SpecRow
            label="Frame"
            value={rack.frameStyle && RACK_FRAME_STYLE_LABELS[rack.frameStyle]}
            mono={false}
          />
          {form.layout === "u" && (
            <>
              <SpecRow label="Capacity" value={`${used} of ${rack.uHeight}U used`} />
              <SpecRow
                label="Numbering"
                value={rack.uNumbering === "bottom-up" ? "Bottom-up" : "Top-down"}
                mono={false}
              />
              <SpecRow
                label="Mounting holes"
                value={MOUNTING_HOLE_LABELS[rack.holeType]}
                mono={false}
              />
              <SpecRow
                label="Hardware"
                value={MOUNTING_HARDWARE_LABELS[rack.mountingHardware]}
                mono={false}
              />
            </>
          )}
          <SpecRow label="Width" value={rack.widthMm ? `${rack.widthMm} mm` : null} />
          <SpecRow label="Depth" value={rack.depthMm ? `${rack.depthMm} mm` : null} />
        </SpecList>
      </Section>

      {/* Masked out for visitors by default, like a device's. */}
      {rack.purchasedAt && (
        <Section title="Ownership">
          <SpecList>
            <SpecRow label="Bought" value={formatDate(rack.purchasedAt)} />
          </SpecList>
        </Section>
      )}

      {rack.devices.length > 0 && (
        <Section title="Contents">
          <ul className="flex flex-col gap-1">
            {[...rack.devices]
              .sort((a, b) => (b.uStart ?? 0) - (a.uStart ?? 0))
              .map((device) => (
                <li key={device.id}>
                  <button
                    type="button"
                    onClick={() => onSelectDevice(device.id)}
                    className="w-full flex items-center gap-2 rounded border border-hairline bg-surface-2/60 px-2 py-1.5 text-left hover:border-accent/50 transition-colors"
                  >
                    {device.uStart != null && (
                      <span className="font-mono text-[10px] text-ink-muted w-7 shrink-0">
                        U{device.uStart}
                      </span>
                    )}
                    <Icon
                      name={iconForDeviceType(device.typeSlug)}
                      size={13}
                      className="text-ink-muted shrink-0"
                    />
                    <span className="text-xs text-ink truncate">{device.name}</span>
                  </button>
                </li>
              ))}
          </ul>
        </Section>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
        {title}
      </h3>
      {children}
    </section>
  );
}

function round(value: number): string {
  return value >= 100 ? value.toFixed(0) : value.toFixed(1);
}
