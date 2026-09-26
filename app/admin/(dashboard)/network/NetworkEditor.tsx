"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  deleteCable,
  deletePort,
  saveCable,
  savePort,
} from "@/lib/actions/lab";
import {
  CABLE_MEDIA,
  POE_MODES,
  PORT_KINDS,
  formatSpeed,
  isNetworkPortKind,
} from "@/lib/specs/common";
import { isWirable, type LabCable, type LabDevice } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { DevicePicker } from "@/components/admin/DevicePicker";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";
import { TabBar } from "@/components/ui/Tabs";

/**
 * Ports and cabling, per device.
 *
 * Cabling is done from one end: pick a port on this device, then pick the port
 * it reaches on another. That mirrors how you actually patch a rack, and it is
 * why the topology view needs no separate diagram.
 */

type Tab = "ports" | "cables";

export interface NetworkEditorProps {
  devices: LabDevice[];
  cables: LabCable[];
  racks: { id: string; name: string }[];
  initialDeviceId: string | null;
}

export function NetworkEditor({
  devices,
  cables,
  racks,
  initialDeviceId,
}: NetworkEditorProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  /**
   * Devices this page has anything to say about.
   *
   * A blanking panel has nothing to plug in, so it is not something you wire
   * up. Anything that already has ports stays, though — hiding it would
   * strand cables the cable layer still draws.
   */
  const wirable = React.useMemo(() => devices.filter(isWirable), [devices]);

  const [deviceId, setDeviceId] = React.useState<string | null>(
    // A `?device=` link can point at a shelf, and landing on one would show an
    // editor with nothing in it and no way to tell why.
    (initialDeviceId && wirable.some((d) => d.id === initialDeviceId)
      ? initialDeviceId
      : null) ??
      wirable[0]?.id ??
      null,
  );

  /**
   * Follow `?device=` when it changes under us.
   *
   * The initialiser above only runs on mount, and arriving from the sidebar
   * while already on this page is a client navigation — the server component
   * re-renders but this one is never remounted, so without this the URL would
   * say one device while the editor still showed another.
   *
   * Comparing against the previous value during render rather than syncing in
   * an effect means this reacts to the prop actually changing, so it cannot
   * clobber an in-page selection: `router.refresh()` after a save re-renders
   * with the same string, which is no change at all.
   */
  const [urlDeviceId, setUrlDeviceId] = React.useState(initialDeviceId);
  if (urlDeviceId !== initialDeviceId) {
    setUrlDeviceId(initialDeviceId);
    if (initialDeviceId && wirable.some((d) => d.id === initialDeviceId)) {
      setDeviceId(initialDeviceId);
    }
  }
  const [tab, setTab] = React.useState<Tab>("ports");

  const device = wirable.find((d) => d.id === deviceId) ?? null;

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

  if (wirable.length === 0) {
    return (
      <EmptyState
        title="Nothing to wire up yet"
        description="Add hardware with ports on it — a switch, a server, a patch panel — then come back to cable it together."
      />
    );
  }

  return (
    <div className="grid lg:grid-cols-[15rem_1fr] gap-4">
      <DevicePicker
        devices={wirable}
        selectedId={deviceId}
        onSelect={setDeviceId}
        label="Devices with ports"
        meta={(d) => {
          const netPorts = d.ports.filter((p) => isNetworkPortKind(p.kind));
          if (netPorts.length === 0) return null;
          const free = netPorts.filter(
            (p) => !connectedPortIds.has(p.id),
          ).length;
          return (
            <span
              className={cn(
                "text-[10px] font-mono shrink-0",
                free === 0 ? "text-warning" : "text-ink-muted",
              )}
            >
              {free}/{netPorts.length}
            </span>
          );
        }}
      />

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

            <TabBar
              tabs={[
                ["ports", `Ports (${device.ports.length})`],
                ["cables", "Cabling"],
              ]}
              value={tab}
              onChange={setTab}
              className="mb-4"
            />

            {tab === "ports" && (
              <PortsTab
                device={device}
                connectedPortIds={connectedPortIds}
                pending={pending}
                onSave={(input) => run(() => savePort(input))}
                onDelete={(id) => run(() => deletePort({ id }))}
              />
            )}

            {tab === "cables" && (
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
  const BLANK = {
    label: "",
    kind: "rj45",
    speedMbps: 1000 as number | null,
    poe: "none" as (typeof POE_MODES)[number],
    face: "rear" as "front" | "rear",
    groupLabel: "",
    isUplink: false,
    notes: "",
  };

  const [adding, setAdding] = React.useState(false);
  /**
   * The port being corrected, if any.
   *
   * `savePort` has always had an update branch; nothing ever passed it an id,
   * so fixing a mistyped label meant deleting the port — which takes its cable
   * with it.
   */
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState(BLANK);
  const [bulkCount, setBulkCount] = React.useState(1);
  const open = adding || editingId !== null;

  function close() {
    setAdding(false);
    setEditingId(null);
    setDraft(BLANK);
    setBulkCount(1);
  }

  function startEdit(port: LabDevice["ports"][number]) {
    setDraft({
      label: port.label,
      kind: port.kind,
      speedMbps: port.speedMbps,
      poe: port.poe as (typeof POE_MODES)[number],
      face: port.face as "front" | "rear",
      groupLabel: port.groupLabel,
      isUplink: port.isUplink,
      notes: port.notes,
    });
    setAdding(false);
    setEditingId(port.id);
  }

  function submit() {
    if (editingId) {
      onSave({ id: editingId, deviceId: device.id, ...draft });
      close();
      return;
    }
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
    close();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <p className="text-xs text-ink-muted flex-1">
          {device.ports.length === 0
            ? "No ports yet. Cables need ports at both ends."
            : `${device.ports.length} ports.`}
        </p>
        <Button
          size="sm"
          onClick={() => (open ? close() : setAdding(true))}
        >
          <Icon name="plus" size={12} />
          Add ports
        </Button>
      </div>

      {open && (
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
            {editingId ? (
              <Field
                label="Group"
                htmlFor="np-group"
                hint="How the datasheet names the run, e.g. Management."
              >
                <Input
                  id="np-group"
                  value={draft.groupLabel}
                  onChange={(e) =>
                    setDraft({ ...draft, groupLabel: e.target.value })
                  }
                />
              </Field>
            ) : (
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
            )}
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
          {!editingId && (
            <Field
              label="Group"
              htmlFor="np-group-add"
              hint="How the datasheet names the run, e.g. Management."
            >
              <Input
                id="np-group-add"
                value={draft.groupLabel}
                onChange={(e) =>
                  setDraft({ ...draft, groupLabel: e.target.value })
                }
              />
            </Field>
          )}
          <Field label="Notes" htmlFor="np-notes">
            <Input
              id="np-notes"
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            />
          </Field>
          {/* The catalogue sets this on an imported switch, and until now
              nothing could see or change it. */}
          <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={draft.isUplink}
              onChange={(e) =>
                setDraft({ ...draft, isUplink: e.target.checked })
              }
            />
            Uplink
          </label>
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={close}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={submit}
              disabled={pending || draft.label.trim() === ""}
            >
              {editingId
                ? "Save port"
                : `Add ${bulkCount > 1 ? `${bulkCount} ports` : "port"}`}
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
              {port.groupLabel ? ` · ${port.groupLabel}` : ""}
            </span>
            {port.isUplink && <Badge tone="accent">Uplink</Badge>}
            {connectedPortIds.has(port.id) ? (
              <Badge tone="success">Patched</Badge>
            ) : (
              <Badge>Free</Badge>
            )}
            <button
              type="button"
              onClick={() => startEdit(port)}
              aria-label={`Edit port ${port.label}`}
              className="rounded p-1 text-ink-muted hover:text-accent transition-colors"
            >
              <Icon name="edit" size={12} />
            </button>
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
  const [colorHex, setColorHex] = React.useState("");
  const [label, setLabel] = React.useState("");

  /**
   * The cable being corrected.
   *
   * Its ends are not editable: moving a cable to different ports is a different
   * cable, and the endpoints are what the topology view is built from. Everything
   * written *about* the run is — `saveCable` has always accepted a label, a
   * colour and a visibility flag that no caller ever sent.
   */
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState({
    medium: "cat6",
    negotiatedSpeedMbps: null as number | null,
    lengthCm: null as number | null,
    label: "",
    colorHex: "",
    notes: "",
    isPublic: true,
  });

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
      label,
      colorHex: colorHex || null,
      isPublic: true,
    });
    setAPortId("");
    setBPortId("");
    setLabel("");
    setColorHex("");
  }

  function startEdit(cable: LabCable) {
    setEdit({
      medium: cable.medium,
      negotiatedSpeedMbps: cable.negotiatedSpeedMbps,
      lengthCm: cable.lengthCm,
      label: cable.label,
      colorHex: cable.colorHex ?? "",
      notes: cable.notes,
      isPublic: cable.isPublic,
    });
    setEditingId(cable.id);
  }

  function saveEdit() {
    const cable = mine.find((c) => c.id === editingId);
    if (!cable) return;
    onSave({
      id: cable.id,
      aPortId: cable.a.portId,
      bPortId: cable.b.portId,
      ...edit,
      colorHex: edit.colorHex || null,
    });
    setEditingId(null);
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

            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Label" htmlFor="c-label" hint="What is written on it.">
                <Input
                  id="c-label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </Field>
              {/* The renderer has always honoured a per-cable colour; both call
                  sites passed null, so the drawing could never match the room. */}
              <Field
                label="Colour"
                htmlFor="c-color"
                hint="Optional — the drawing uses it instead of the colour for its type."
              >
                <div className="flex items-center gap-2">
                  <input
                    id="c-color"
                    type="color"
                    value={colorHex || "#888888"}
                    onChange={(e) => setColorHex(e.target.value)}
                    className="h-9 w-12 rounded border border-hairline bg-surface-2"
                  />
                  {colorHex && (
                    <Button size="sm" onClick={() => setColorHex("")}>
                      Clear
                    </Button>
                  )}
                </div>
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

      {editingId && (
        <div className="rounded-lg border border-accent/40 bg-surface-1 p-3 flex flex-col gap-3">
          <h3 className="text-xs font-medium text-ink">
            Edit this cable — its ends stay where they are
          </h3>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Cable type" htmlFor="ce-med">
              <Select
                id="ce-med"
                value={edit.medium}
                onChange={(e) => setEdit({ ...edit, medium: e.target.value })}
              >
                {CABLE_MEDIA.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Link speed (Mbps)" htmlFor="ce-speed">
              <Input
                id="ce-speed"
                type="number"
                mono
                value={edit.negotiatedSpeedMbps ?? ""}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    negotiatedSpeedMbps:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </Field>
            <Field label="Length (cm)" htmlFor="ce-len">
              <Input
                id="ce-len"
                type="number"
                mono
                value={edit.lengthCm ?? ""}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    lengthCm:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Label" htmlFor="ce-label">
              <Input
                id="ce-label"
                value={edit.label}
                onChange={(e) => setEdit({ ...edit, label: e.target.value })}
              />
            </Field>
            <Field label="Colour" htmlFor="ce-color">
              <div className="flex items-center gap-2">
                <input
                  id="ce-color"
                  type="color"
                  value={edit.colorHex || "#888888"}
                  onChange={(e) => setEdit({ ...edit, colorHex: e.target.value })}
                  className="h-9 w-12 rounded border border-hairline bg-surface-2"
                />
                {edit.colorHex && (
                  <Button size="sm" onClick={() => setEdit({ ...edit, colorHex: "" })}>
                    Clear
                  </Button>
                )}
              </div>
            </Field>
          </div>
          <Field label="Notes" htmlFor="ce-notes">
            <Input
              id="ce-notes"
              value={edit.notes}
              onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
            />
          </Field>
          <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={edit.isPublic}
              onChange={(e) => setEdit({ ...edit, isPublic: e.target.checked })}
            />
            Show on the public site
          </label>
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setEditingId(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={saveEdit}
              disabled={pending}
            >
              Save cable
            </Button>
          </div>
        </div>
      )}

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
                  {cable.label && (
                    <span className="text-[10px] text-ink-secondary truncate max-w-24">
                      {cable.label}
                    </span>
                  )}
                  {cable.colorHex && (
                    <span
                      aria-label={`Cable colour ${cable.colorHex}`}
                      title={cable.colorHex}
                      className="h-3 w-3 rounded-full border border-hairline shrink-0"
                      style={{ background: cable.colorHex }}
                    />
                  )}
                  <Badge>{cable.medium}</Badge>
                  {!cable.isPublic && <Badge tone="neutral">Hidden</Badge>}
                  {cable.negotiatedSpeedMbps && (
                    <span className="text-[10px] font-mono text-ink-muted">
                      {formatSpeed(cable.negotiatedSpeedMbps)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => startEdit(cable)}
                    aria-label={`Edit the cable from ${near.portLabel}`}
                    className="rounded p-1 text-ink-muted hover:text-accent transition-colors"
                  >
                    <Icon name="edit" size={12} />
                  </button>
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
