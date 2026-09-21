"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  deleteCable,
  deletePort,
  deleteWorkload,
  saveCable,
  savePort,
  saveWorkload,
} from "@/lib/actions/lab";
import { deviceType } from "@/lib/specs/deviceTypes";
import {
  CABLE_MEDIA,
  POE_MODES,
  PORT_KINDS,
  formatSpeed,
  isNetworkPortKind,
} from "@/lib/specs/common";
import type { LabCable, LabDevice, LabWorkload } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Toggle } from "@/components/ui/Field";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";

/**
 * Ports, cabling and the software stack, per device.
 *
 * Cabling is done from one end: pick a port on this device, then pick the port
 * it reaches on another. That mirrors how you actually patch a rack, and it is
 * why the topology view needs no separate diagram.
 */

type Tab = "ports" | "cables" | "software";

export interface NetworkEditorProps {
  devices: LabDevice[];
  cables: LabCable[];
  racks: { id: string; name: string }[];
  initialDeviceId: string | null;
  initialTab: "ports" | "software";
}

export function NetworkEditor({
  devices,
  cables,
  racks,
  initialDeviceId,
  initialTab,
}: NetworkEditorProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  /**
   * Devices this page has anything to say about.
   *
   * A blanking panel has no ports and runs nothing, so it is not something you
   * wire up or install software on. Anything that already has rows stays,
   * though — hiding it would strand data the cable layer still draws.
   */
  const wirable = React.useMemo(
    () =>
      devices.filter((d) => {
        const type = deviceType(d.typeSlug);
        return (
          type.hasPorts ||
          type.hasSoftware ||
          d.ports.length > 0 ||
          d.workloads.length > 0
        );
      }),
    [devices],
  );

  const [deviceId, setDeviceId] = React.useState<string | null>(
    // A `?device=` link can point at a shelf, and landing on one would show an
    // editor with nothing in it and no way to tell why.
    (initialDeviceId && wirable.some((d) => d.id === initialDeviceId)
      ? initialDeviceId
      : null) ??
      wirable[0]?.id ??
      null,
  );
  const [tab, setTab] = React.useState<Tab>(initialTab);

  const device = wirable.find((d) => d.id === deviceId) ?? null;

  // Likewise for `?tab=software` on something that does not run any.
  const tabs = React.useMemo(() => {
    if (!device) return [] as Tab[];
    const type = deviceType(device.typeSlug);
    const list: Tab[] = [];
    if (type.hasPorts || device.ports.length > 0) list.push("ports", "cables");
    if (type.hasSoftware || device.workloads.length > 0) list.push("software");
    return list;
  }, [device]);

  // Derived, not corrected in an effect: a `?tab=software` link to something
  // that runs none should never render that tab, not even once.
  const activeTab = tabs.includes(tab) ? tab : (tabs[0] ?? tab);
  const rackName = (id: string | null) =>
    racks.find((r) => r.id === id)?.name ?? "Not racked";

  const connectedPortIds = React.useMemo(() => {
    const ids = new Set<string>();
    for (const cable of cables) {
      ids.add(cable.a.portId);
      ids.add(cable.b.portId);
    }
    return ids;
  }, [cables]);

  function run<T>(
    action: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
    after?: () => void,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        after?.();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  if (devices.length === 0) {
    return (
      <EmptyState
        title="No devices yet"
        description="Add hardware to a rack first, then come back to wire it together."
      />
    );
  }

  return (
    <div className="grid lg:grid-cols-[15rem_1fr] gap-4">
      <aside className="rounded-lg border border-hairline bg-surface-1 p-2 max-h-[40rem] overflow-y-auto">
        <ul className="flex flex-col gap-0.5">
          {wirable.map((d) => {
            const netPorts = d.ports.filter((p) => isNetworkPortKind(p.kind));
            const free = netPorts.filter(
              (p) => !connectedPortIds.has(p.id),
            ).length;
            return (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => setDeviceId(d.id)}
                  className={cn(
                    "w-full flex items-center gap-2 rounded px-2 py-1.5 text-left transition-colors",
                    deviceId === d.id
                      ? "bg-accent/12 text-accent"
                      : "text-ink-secondary hover:bg-surface-2",
                  )}
                >
                  <Icon
                    name={iconForDeviceType(d.typeSlug)}
                    size={12}
                    className="shrink-0"
                  />
                  <span className="text-xs truncate flex-1">{d.name}</span>
                  {netPorts.length > 0 && (
                    <span
                      className={cn(
                        "text-[10px] font-mono shrink-0",
                        free === 0 ? "text-warning" : "text-ink-muted",
                      )}
                    >
                      {free}/{netPorts.length}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="min-w-0">
        {error && <Notice tone="danger" className="mb-3">{error}</Notice>}

        {device && (
          <>
            <div className="flex items-baseline gap-2 mb-3 flex-wrap">
              <h2 className="text-sm font-semibold text-ink">{device.name}</h2>
              <span className="text-xs text-ink-muted">
                {rackName(device.rackId)}
              </span>
            </div>

            <nav className="flex border-b border-hairline mb-4" role="tablist">
              {(
                [
                  ["ports", `Ports (${device.ports.length})`],
                  ["cables", "Cabling"],
                  ["software", `Software (${countWorkloads(device.workloads)})`],
                ] as const
              )
                .filter(([value]) => tabs.includes(value))
                .map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === value}
                  onClick={() => setTab(value)}
                  className={cn(
                    "px-3 h-9 text-xs border-b-2 -mb-px transition-colors",
                    activeTab === value
                      ? "border-accent text-accent font-medium"
                      : "border-transparent text-ink-secondary hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </nav>

            {activeTab === "ports" && (
              <PortsTab
                device={device}
                connectedPortIds={connectedPortIds}
                pending={pending}
                onSave={(input) => run(() => savePort(input))}
                onDelete={(id) => run(() => deletePort({ id }))}
              />
            )}

            {activeTab === "cables" && (
              <CablesTab
                device={device}
                devices={devices}
                cables={cables}
                connectedPortIds={connectedPortIds}
                pending={pending}
                rackName={rackName}
                onSave={(input) => run(() => saveCable(input))}
                onDelete={(id) => run(() => deleteCable({ id }))}
              />
            )}

            {activeTab === "software" && (
              <SoftwareTab
                device={device}
                pending={pending}
                onSave={(input) => run(() => saveWorkload(input))}
                onDelete={(id) => run(() => deleteWorkload({ id }))}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function PortsTab({
  device,
  connectedPortIds,
  pending,
  onSave,
  onDelete,
}: {
  device: LabDevice;
  connectedPortIds: Set<string>;
  pending: boolean;
  onSave: (input: Parameters<typeof savePort>[0]) => void;
  onDelete: (id: string) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState({
    label: "",
    kind: "rj45",
    speedMbps: 1000 as number | null,
    poe: "none" as (typeof POE_MODES)[number],
    face: "rear" as "front" | "rear",
    groupLabel: "",
    isUplink: false,
  });
  const [bulkCount, setBulkCount] = React.useState(1);

  function add() {
    // Adding twenty-four ports one at a time would be absurd, so a count is
    // offered and the labels are numbered for you.
    for (let i = 0; i < bulkCount; i++) {
      onSave({
        deviceId: device.id,
        ...draft,
        label:
          bulkCount === 1 ? draft.label : `${draft.label || "Port"} ${i + 1}`,
      });
    }
    setAdding(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <p className="text-xs text-ink-muted flex-1">
          {device.ports.length === 0
            ? "No ports yet. Cables need ports at both ends."
            : `${device.ports.length} ports.`}
        </p>
        <Button size="sm" onClick={() => setAdding((v) => !v)}>
          <Icon name="plus" size={12} />
          Add ports
        </Button>
      </div>

      {adding && (
        <div className="rounded-lg border border-hairline bg-surface-1 p-3 flex flex-col gap-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Label" htmlFor="np-label">
              <Input
                id="np-label"
                value={draft.label}
                placeholder="GbE"
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
            </Field>
            <Field label="How many" htmlFor="np-count">
              <Input
                id="np-count"
                type="number"
                min={1}
                max={96}
                mono
                value={bulkCount}
                onChange={(e) =>
                  setBulkCount(Math.max(1, Number(e.target.value)))
                }
              />
            </Field>
            <Field label="Connector" htmlFor="np-kind">
              <Select
                id="np-kind"
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
              >
                {PORT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Speed (Mbps)" htmlFor="np-speed">
              <Input
                id="np-speed"
                type="number"
                mono
                value={draft.speedMbps ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    speedMbps:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </Field>
            <Field label="PoE" htmlFor="np-poe">
              <Select
                id="np-poe"
                value={draft.poe}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    poe: e.target.value as (typeof POE_MODES)[number],
                  })
                }
              >
                {POE_MODES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Face" htmlFor="np-face">
              <Select
                id="np-face"
                value={draft.face}
                onChange={(e) =>
                  setDraft({ ...draft, face: e.target.value as "front" | "rear" })
                }
              >
                <option value="rear">Rear</option>
                <option value="front">Front</option>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={add} disabled={pending}>
              Add {bulkCount > 1 ? `${bulkCount} ports` : "port"}
            </Button>
          </div>
        </div>
      )}

      <ul className="flex flex-col gap-1">
        {device.ports.map((port) => (
          <li
            key={port.id}
            className="flex items-center gap-2 rounded border border-hairline bg-surface-1 px-2.5 py-1.5"
          >
            <span className="text-xs font-mono text-ink truncate w-28 shrink-0">
              {port.label}
            </span>
            <span className="text-[10px] text-ink-muted flex-1 truncate">
              {port.kind}
              {port.speedMbps ? ` · ${formatSpeed(port.speedMbps)}` : ""}
              {port.poe !== "none" ? ` · PoE ${port.poe}` : ""} · {port.face}
            </span>
            {connectedPortIds.has(port.id) ? (
              <Badge tone="success">Patched</Badge>
            ) : (
              <Badge>Free</Badge>
            )}
            <button
              type="button"
              onClick={() => onDelete(port.id)}
              aria-label={`Delete port ${port.label}`}
              className="rounded p-1 text-ink-muted hover:text-danger transition-colors"
            >
              <Icon name="trash" size={12} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function CablesTab({
  device,
  devices,
  cables,
  connectedPortIds,
  pending,
  rackName,
  onSave,
  onDelete,
}: {
  device: LabDevice;
  devices: LabDevice[];
  cables: LabCable[];
  connectedPortIds: Set<string>;
  pending: boolean;
  rackName: (id: string | null) => string;
  onSave: (input: Parameters<typeof saveCable>[0]) => void;
  onDelete: (id: string) => void;
}) {
  const mine = cables.filter(
    (c) => c.a.deviceId === device.id || c.b.deviceId === device.id,
  );

  const freePorts = device.ports.filter((p) => !connectedPortIds.has(p.id));
  const [aPortId, setAPortId] = React.useState("");
  const [targetDeviceId, setTargetDeviceId] = React.useState("");
  const [bPortId, setBPortId] = React.useState("");
  const [medium, setMedium] = React.useState("cat6");
  const [speed, setSpeed] = React.useState<number | null>(null);
  const [lengthCm, setLengthCm] = React.useState<number | null>(null);

  const target = devices.find((d) => d.id === targetDeviceId);
  const targetFree =
    target?.ports.filter((p) => !connectedPortIds.has(p.id)) ?? [];

  function connect() {
    if (!aPortId || !bPortId) return;
    onSave({
      aPortId,
      bPortId,
      medium,
      negotiatedSpeedMbps: speed,
      lengthCm,
      isPublic: true,
    });
    setAPortId("");
    setBPortId("");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg border border-hairline bg-surface-1 p-3">
        <h3 className="text-xs font-medium text-ink mb-3">Run a new cable</h3>
        {freePorts.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Every port on this device is already patched.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="From this device" htmlFor="c-a">
                <Select
                  id="c-a"
                  value={aPortId}
                  onChange={(e) => setAPortId(e.target.value)}
                >
                  <option value="">Choose a port…</option>
                  {freePorts.map((port) => (
                    <option key={port.id} value={port.id}>
                      {port.label} ({port.kind})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="To device" htmlFor="c-dev">
                <Select
                  id="c-dev"
                  value={targetDeviceId}
                  onChange={(e) => {
                    setTargetDeviceId(e.target.value);
                    setBPortId("");
                  }}
                >
                  <option value="">Choose…</option>
                  {devices
                    .filter((d) => d.id !== device.id && d.ports.length > 0)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} — {rackName(d.rackId)}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label="To port" htmlFor="c-b">
                <Select
                  id="c-b"
                  value={bPortId}
                  onChange={(e) => setBPortId(e.target.value)}
                  disabled={!target}
                >
                  <option value="">Choose a port…</option>
                  {targetFree.map((port) => (
                    <option key={port.id} value={port.id}>
                      {port.label} ({port.kind})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Cable type" htmlFor="c-med">
                <Select
                  id="c-med"
                  value={medium}
                  onChange={(e) => setMedium(e.target.value)}
                >
                  {CABLE_MEDIA.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Link speed (Mbps)" htmlFor="c-speed">
                <Input
                  id="c-speed"
                  type="number"
                  mono
                  value={speed ?? ""}
                  onChange={(e) =>
                    setSpeed(e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
              <Field label="Length (cm)" htmlFor="c-len">
                <Input
                  id="c-len"
                  type="number"
                  mono
                  value={lengthCm ?? ""}
                  onChange={(e) =>
                    setLengthCm(
                      e.target.value === "" ? null : Number(e.target.value),
                    )
                  }
                />
              </Field>
            </div>

            <div className="flex justify-end">
              <Button
                size="sm"
                variant="primary"
                onClick={connect}
                disabled={pending || !aPortId || !bPortId}
              >
                <Icon name="cable" size={12} />
                Connect
              </Button>
            </div>
          </div>
        )}
      </div>

      <div>
        <h3 className="text-xs font-medium text-ink mb-2">
          Cables on this device ({mine.length})
        </h3>
        {mine.length === 0 ? (
          <p className="text-xs text-ink-muted">Nothing patched yet.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {mine.map((cable) => {
              const isA = cable.a.deviceId === device.id;
              const near = isA ? cable.a : cable.b;
              const far = isA ? cable.b : cable.a;
              return (
                <li
                  key={cable.id}
                  className="flex items-center gap-2 rounded border border-hairline bg-surface-1 px-2.5 py-1.5"
                >
                  <span className="text-xs font-mono text-ink w-24 truncate shrink-0">
                    {near.portLabel}
                  </span>
                  <Icon name="chevronRight" size={11} className="text-ink-muted shrink-0" />
                  <span className="text-xs text-ink truncate flex-1">
                    {far.deviceName}
                    <span className="text-ink-muted font-mono text-[10px]">
                      {" "}
                      {far.portLabel}
                    </span>
                  </span>
                  <Badge>{cable.medium}</Badge>
                  {cable.negotiatedSpeedMbps && (
                    <span className="text-[10px] font-mono text-ink-muted">
                      {formatSpeed(cable.negotiatedSpeedMbps)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(cable.id)}
                    aria-label="Unplug this cable"
                    className="rounded p-1 text-ink-muted hover:text-danger transition-colors"
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function SoftwareTab({
  device,
  pending,
  onSave,
  onDelete,
}: {
  device: LabDevice;
  pending: boolean;
  onSave: (input: Parameters<typeof saveWorkload>[0]) => void;
  onDelete: (id: string) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState({
    kind: "service" as LabWorkload["kind"],
    name: "",
    vendor: "",
    version: "",
    role: "",
    parentWorkloadId: null as string | null,
    isPublic: true,
  });

  const flat = flattenTree(device.workloads);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <p className="text-xs text-ink-muted flex-1 leading-relaxed">
          Nest things the way they actually run: a hypervisor holds VMs, a VM
          holds a container runtime, the runtime holds services.
        </p>
        <Button size="sm" onClick={() => setAdding((v) => !v)}>
          <Icon name="plus" size={12} />
          Add
        </Button>
      </div>

      {adding && (
        <div className="rounded-lg border border-hairline bg-surface-1 p-3 flex flex-col gap-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Name" htmlFor="w-name" required>
              <Input
                id="w-name"
                value={draft.name}
                placeholder="Proxmox VE"
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <Field label="Kind" htmlFor="w-kind">
              <Select
                id="w-kind"
                value={draft.kind}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    kind: e.target.value as LabWorkload["kind"],
                  })
                }
              >
                <option value="os">Operating system</option>
                <option value="hypervisor">Hypervisor</option>
                <option value="vm">Virtual machine</option>
                <option value="container">Container runtime</option>
                <option value="service">Service</option>
              </Select>
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Version" htmlFor="w-ver">
              <Input
                id="w-ver"
                mono
                value={draft.version}
                onChange={(e) => setDraft({ ...draft, version: e.target.value })}
              />
            </Field>
            <Field label="Role" htmlFor="w-role">
              <Input
                id="w-role"
                value={draft.role}
                placeholder="Media server"
                onChange={(e) => setDraft({ ...draft, role: e.target.value })}
              />
            </Field>
            <Field label="Runs inside" htmlFor="w-parent">
              <Select
                id="w-parent"
                value={draft.parentWorkloadId ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    parentWorkloadId: e.target.value || null,
                  })
                }
              >
                <option value="">Directly on the hardware</option>
                {flat.map((w) => (
                  <option key={w.id} value={w.id}>
                    {"— ".repeat(w.depth)}
                    {w.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Toggle
            checked={draft.isPublic}
            onChange={(value) => setDraft({ ...draft, isPublic: value })}
            label="Show publicly"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={pending || !draft.name.trim()}
              onClick={() => {
                onSave({ deviceId: device.id, ...draft });
                setDraft({ ...draft, name: "", version: "", role: "" });
                setAdding(false);
              }}
            >
              Add
            </Button>
          </div>
        </div>
      )}

      {flat.length === 0 ? (
        <p className="text-xs text-ink-muted">Nothing recorded yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {flat.map((w) => (
            <li
              key={w.id}
              className="flex items-center gap-2 rounded border border-hairline bg-surface-1 px-2.5 py-1.5"
              style={{ marginLeft: w.depth * 16 }}
            >
              <span className="text-xs text-ink truncate flex-1">{w.name}</span>
              {w.version && (
                <span className="text-[10px] font-mono text-ink-muted">
                  {w.version}
                </span>
              )}
              <Badge>{w.kind}</Badge>
              {!w.isPublic && <Badge tone="warning">Hidden</Badge>}
              <button
                type="button"
                onClick={() => onDelete(w.id)}
                aria-label={`Delete ${w.name}`}
                className="rounded p-1 text-ink-muted hover:text-danger transition-colors"
              >
                <Icon name="trash" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function flattenTree(
  workloads: LabWorkload[],
  depth = 0,
): (LabWorkload & { depth: number })[] {
  return workloads.flatMap((w) => [
    { ...w, depth },
    ...flattenTree(w.children, depth + 1),
  ]);
}

function countWorkloads(workloads: LabWorkload[]): number {
  return flattenTree(workloads).length;
}
