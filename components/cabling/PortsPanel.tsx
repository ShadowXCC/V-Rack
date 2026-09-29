"use client";

import * as React from "react";
import { deletePort, savePort } from "@/lib/actions/lab";
import {
  CABLE_CATEGORY_INFO,
  portKindFits,
  portKindLabel,
  portKindsIn,
  type CableCategory,
  type PortKind,
} from "@/lib/specs/cabling";
import { POE_MODES, formatSpeed } from "@/lib/specs/common";
import { isWirable, type LabCable, type LabDevice } from "@/lib/lab/types";
import { cablesByPort, farEnd, portsIn, roomIn } from "@/lib/lab/wiring";
import { cn } from "@/lib/cn";
import { useAction } from "@/lib/admin/useAction";
import { DevicePicker } from "@/components/admin/DevicePicker";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";

/**
 * One category's ports, per device.
 *
 * A switch's RJ45 jacks and its power inlet are both ports, but nobody adding
 * a PDU's outlets wants to scroll past twenty-four network ports to do it. So
 * each category page lists and adds only its own kinds.
 */

type PoeMode = (typeof POE_MODES)[number];

export function PortsPanel({
  category,
  devices,
  cables,
  initialDeviceId,
}: {
  category: CableCategory;
  devices: LabDevice[];
  cables: LabCable[];
  initialDeviceId: string | null;
}) {
  const { pending, error, fieldError, run } = useAction();

  // A blanking panel has nothing to plug in, and a cloud service has nothing
  // but a tunnel, so it only shows up under Other. Anything that already has
  // ports here stays, though — hiding it would strand the cables on it.
  const wirable = React.useMemo(
    () =>
      devices.filter(
        (d) =>
          isWirable(d) &&
          (portsIn(d, category).length > 0 ||
            portKindsIn(category).some((k) => portKindFits(k, d.typeSlug))),
      ),
    [devices, category],
  );
  const byPort = React.useMemo(() => cablesByPort(cables), [cables]);

  const pick = (id: string | null) =>
    id && wirable.some((d) => d.id === id) ? id : null;
  const [deviceId, setDeviceId] = React.useState<string | null>(
    pick(initialDeviceId) ?? wirable[0]?.id ?? null,
  );

  // Follow `?device=` when it changes under a page that is already open. See
  // the same pattern on the software page for why this is not an effect.
  const [urlDeviceId, setUrlDeviceId] = React.useState(initialDeviceId);
  if (urlDeviceId !== initialDeviceId) {
    setUrlDeviceId(initialDeviceId);
    if (pick(initialDeviceId)) setDeviceId(initialDeviceId);
  }

  const device = wirable.find((d) => d.id === deviceId) ?? null;

  if (wirable.length === 0) {
    return (
      <EmptyState
        title="Nothing to wire up yet"
        description="Add hardware with ports first — a switch, a server, a PDU."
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
          const mine = portsIn(d, category);
          if (mine.length === 0) return null;
          const free = mine.filter((p) => roomIn(p, d, byPort) > 0).length;
          return (
            <span
              className={cn(
                "text-[10px] font-mono shrink-0",
                free === 0 ? "text-warning" : "text-ink-muted",
              )}
            >
              {free}/{mine.length}
            </span>
          );
        }}
      />

      <div className="min-w-0">
        {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
        {device && (
          <DevicePorts
            key={device.id}
            category={category}
            device={device}
            byPort={byPort}
            pending={pending}
            fieldError={fieldError}
            onSave={(input) => run(() => savePort(input))}
            onDelete={(id) => run(() => deletePort({ id }))}
          />
        )}
      </div>
    </div>
  );
}

function DevicePorts({
  category,
  device,
  byPort,
  pending,
  fieldError,
  onSave,
  onDelete,
}: {
  category: CableCategory;
  device: LabDevice;
  byPort: Map<string, LabCable[]>;
  pending: boolean;
  fieldError: (name: string) => string[] | undefined;
  onSave: (input: Parameters<typeof savePort>[0]) => void;
  onDelete: (id: string) => void;
}) {
  const kinds = portKindsIn(category).filter((k) => portKindFits(k, device.typeSlug));
  const network = category === "network";
  const blank = {
    label: "",
    kind: (kinds[0] ?? "other") as PortKind,
    speedMbps: (network ? 1000 : null) as number | null,
    poe: "none" as PoeMode,
    face: "rear" as "front" | "rear",
    groupLabel: "",
    isUplink: false,
    notes: "",
  };

  const ports = portsIn(device, category);
  const [adding, setAdding] = React.useState(false);
  /**
   * The port being corrected, if any. Fixing a mistyped label should never
   * mean deleting the port, which takes its cable with it.
   */
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState(blank);
  const [bulkCount, setBulkCount] = React.useState(1);
  const open = adding || editingId !== null;

  function close() {
    setAdding(false);
    setEditingId(null);
    setDraft(blank);
    setBulkCount(1);
  }

  function startEdit(port: LabDevice["ports"][number]) {
    setDraft({
      label: port.label,
      kind: port.kind as PortKind,
      speedMbps: port.speedMbps,
      poe: port.poe as PoeMode,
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
        label: bulkCount === 1 ? draft.label : `${draft.label || "Port"} ${i + 1}`,
      });
    }
    close();
  }

  const noun = CABLE_CATEGORY_INFO[category].label.toLowerCase();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-ink">{device.name}</h2>
        <p className="text-xs text-ink-muted flex-1">
          {ports.length === 0
            ? `No ${noun} ports.`
            : `${ports.length} ${noun} ${ports.length === 1 ? "port" : "ports"}.`}
        </p>
        <Button
          size="sm"
          onClick={() => (open ? close() : setAdding(true))}
          // A cloud service left with, say, an RJ45 from an import can have it
          // edited or removed here, but not joined by more.
          disabled={kinds.length === 0 && !open}
        >
          <Icon name="plus" size={12} />
          Add ports
        </Button>
      </div>

      {open && (
        <div className="rounded-lg border border-hairline bg-surface-1 p-3 flex flex-col gap-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Label" htmlFor="np-label" error={fieldError("label")}>
              <Input
                id="np-label"
                value={draft.label}
                placeholder={network ? "GbE" : "Outlet"}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
            </Field>
            {editingId ? (
              <Field label="Group" htmlFor="np-group" hint="As the datasheet names it.">
                <Input
                  id="np-group"
                  value={draft.groupLabel}
                  onChange={(e) => setDraft({ ...draft, groupLabel: e.target.value })}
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
                  onChange={(e) => setBulkCount(Math.max(1, Number(e.target.value)))}
                />
              </Field>
            )}
            <Field label="Connector" htmlFor="np-kind" error={fieldError("kind")}>
              <Select
                id="np-kind"
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as PortKind })}
              >
                {/* A port being corrected keeps its own kind on the list, even
                    one this device could no longer be given. */}
                {(kinds.includes(draft.kind) ? kinds : [draft.kind, ...kinds]).map((k) => (
                  <option key={k} value={k}>
                    {portKindLabel(k)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            {network && (
              <>
                <Field label="Speed (Mbps)" htmlFor="np-speed">
                  <Input
                    id="np-speed"
                    type="number"
                    mono
                    value={draft.speedMbps ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        speedMbps: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </Field>
                <Field label="PoE" htmlFor="np-poe">
                  <Select
                    id="np-poe"
                    value={draft.poe}
                    onChange={(e) => setDraft({ ...draft, poe: e.target.value as PoeMode })}
                  >
                    {POE_MODES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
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
            <Field label="Group" htmlFor="np-group-add" hint="As the datasheet names it.">
              <Input
                id="np-group-add"
                value={draft.groupLabel}
                onChange={(e) => setDraft({ ...draft, groupLabel: e.target.value })}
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
          {network && (
            <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={draft.isUplink}
                onChange={(e) => setDraft({ ...draft, isUplink: e.target.checked })}
              />
              Uplink
            </label>
          )}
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
        {ports.map((port) => {
          const inUse = byPort.get(port.id) ?? [];
          const far = inUse.map((c) => farEnd(c, port.id).deviceName);
          return (
            <li
              key={port.id}
              className="flex items-center gap-2 rounded border border-hairline bg-surface-1 px-2.5 py-1.5"
            >
              <span className="text-xs font-mono text-ink truncate w-28 shrink-0">
                {port.label}
              </span>
              <span className="text-[10px] text-ink-muted flex-1 truncate">
                {portKindLabel(port.kind)}
                {port.speedMbps ? ` · ${formatSpeed(port.speedMbps)}` : ""}
                {port.poe !== "none" ? ` · PoE ${port.poe}` : ""} · {port.face}
                {port.groupLabel ? ` · ${port.groupLabel}` : ""}
              </span>
              {port.isUplink && <Badge tone="accent">Uplink</Badge>}
              {far.length > 0 ? (
                <Badge tone="success" className="max-w-40 truncate">
                  <span className="truncate" title={far.join(", ")}>
                    {far.length === 1 ? `→ ${far[0]}` : `${far.length} links`}
                  </span>
                </Badge>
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
          );
        })}
      </ul>
    </div>
  );
}
