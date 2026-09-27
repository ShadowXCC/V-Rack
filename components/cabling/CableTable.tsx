"use client";

import * as React from "react";
import { deleteCable, saveCable } from "@/lib/actions/lab";
import {
  adapterLabel,
  asAdapter,
  cableTypeLabel,
  checkConnection,
  describeDetails,
  typesBetween,
  typesIn,
  type CableCategory,
  type CableEnd,
  type CableType,
} from "@/lib/specs/cabling";
import { formatSpeed } from "@/lib/specs/common";
import type { CableEndpoint, LabCable, LabDevice } from "@/lib/lab/types";
import { useAction } from "@/lib/admin/useAction";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";
import {
  CableForm,
  draftFromCable,
  draftPayload,
  type CableDraft,
} from "./CableForm";

/**
 * Every cable in one category, with a way to find one and fix it.
 *
 * Running new cables happens in the editor, on the floor, where you can see
 * both ends. This is where you come to answer "what is plugged into what" and
 * correct what was written about a run.
 */

export function CableTable({
  category,
  cables,
  devices,
  initialDeviceId,
}: {
  category: CableCategory;
  /** Already narrowed to this category. */
  cables: LabCable[];
  devices: LabDevice[];
  initialDeviceId: string | null;
}) {
  const { pending, error, run } = useAction();
  const [query, setQuery] = React.useState("");
  const [type, setType] = React.useState<CableType | "">("");
  const [deviceId, setDeviceId] = React.useState(initialDeviceId ?? "");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<CableDraft | null>(null);

  // Follow `?device=` when a sidebar or inspector link changes it under us.
  const [urlDeviceId, setUrlDeviceId] = React.useState(initialDeviceId);
  if (urlDeviceId !== initialDeviceId) {
    setUrlDeviceId(initialDeviceId);
    setDeviceId(initialDeviceId ?? "");
  }

  const typeOf = React.useMemo(
    () => new Map(devices.map((d) => [d.id, d.typeSlug])),
    [devices],
  );
  const endOf = (endpoint: CableEndpoint, adapter: string | null): CableEnd => ({
    kind: endpoint.portKind,
    deviceTypeSlug: typeOf.get(endpoint.deviceId) ?? "generic",
    adapter,
  });

  // Only devices that have something in this category are worth filtering by.
  const cabledDevices = React.useMemo(() => {
    const ids = new Set(cables.flatMap((c) => [c.a.deviceId, c.b.deviceId]));
    return devices
      .filter((d) => ids.has(d.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [cables, devices]);

  const shown = cables.filter((c) => {
    if (type && c.medium !== type) return false;
    if (deviceId && c.a.deviceId !== deviceId && c.b.deviceId !== deviceId) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return [c.a.deviceName, c.a.portLabel, c.b.deviceName, c.b.portLabel, c.label, c.notes]
      .some((s) => s.toLowerCase().includes(q));
  });

  function startEdit(cable: LabCable) {
    setEditingId(cable.id);
    setDraft(draftFromCable(cable));
  }

  function saveEdit(cable: LabCable) {
    if (!draft) return;
    // An adapter only stays if the new type still needs it. Switching an
    // adapted HDMI run to plain DisplayPort drops the DP→HDMI adapter.
    const withAdapters = checkConnection(
      draft.medium,
      endOf(cable.a, cable.aAdapter),
      endOf(cable.b, cable.bAdapter),
    ).ok;
    run(
      () =>
        saveCable({
          id: cable.id,
          aPortId: cable.a.portId,
          bPortId: cable.b.portId,
          aAdapter: withAdapters ? asAdapter(cable.aAdapter) : null,
          bAdapter: withAdapters ? asAdapter(cable.bAdapter) : null,
          ...draftPayload(draft),
        }),
      () => setEditingId(null),
    );
  }

  if (cables.length === 0) {
    return (
      <EmptyState
        icon={<Icon name="cable" size={28} />}
        title="No cables yet"
        description="Run them in the editor, where you can see both ends."
        action={
          <ButtonLink href={`/admin/cabling?category=${category}`} variant="primary" size="sm">
            Open the editor
          </ButtonLink>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid sm:grid-cols-[1fr_12rem_14rem] gap-3">
        <Field label="Search" htmlFor={`ct-${category}-q`}>
          <Input
            id={`ct-${category}-q`}
            value={query}
            placeholder="Device, port or label"
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        <Field label="Type" htmlFor={`ct-${category}-type`}>
          <Select
            id={`ct-${category}-type`}
            value={type}
            onChange={(e) => setType(e.target.value as CableType | "")}
          >
            <option value="">All types</option>
            {typesIn(category).map((t) => (
              <option key={t} value={t}>
                {cableTypeLabel(t)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Device" htmlFor={`ct-${category}-device`}>
          <Select
            id={`ct-${category}-device`}
            value={deviceId}
            onChange={(e) => setDeviceId(e.target.value)}
          >
            <option value="">All devices</option>
            {cabledDevices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {error && <Notice tone="danger">{error}</Notice>}

      <p className="text-xs text-ink-muted">
        {shown.length === cables.length
          ? `${cables.length} ${cables.length === 1 ? "cable" : "cables"}.`
          : `${shown.length} of ${cables.length} cables.`}
      </p>

      <ul className="flex flex-col gap-1">
        {shown.map((cable) => {
          const details = describeDetails(cable.medium, cable.details);
          const editing = editingId === cable.id;
          return (
            <li
              key={cable.id}
              className="rounded border border-hairline bg-surface-1"
              data-cable-id={cable.id}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5">
                <EndLabel end={cable.a} adapter={cable.aAdapter} />
                <Icon name="link" size={11} className="text-ink-muted shrink-0" />
                <EndLabel end={cable.b} adapter={cable.bAdapter} />
                <span className="flex-1" />
                {cable.label && (
                  <span className="text-[10px] text-ink-secondary truncate max-w-32">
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
                <Badge>{cableTypeLabel(cable.medium)}</Badge>
                {details && <span className="text-[10px] text-ink-muted">{details}</span>}
                {cable.negotiatedSpeedMbps && (
                  <span className="text-[10px] font-mono text-ink-muted">
                    {formatSpeed(cable.negotiatedSpeedMbps)}
                  </span>
                )}
                {cable.lengthCm && (
                  <span className="text-[10px] font-mono text-ink-muted">
                    {formatLength(cable.lengthCm)}
                  </span>
                )}
                {!cable.isPublic && <Badge tone="neutral">Hidden</Badge>}
                <button
                  type="button"
                  onClick={() => (editing ? setEditingId(null) : startEdit(cable))}
                  aria-label={`Edit the cable from ${cable.a.deviceName} ${cable.a.portLabel}`}
                  aria-expanded={editing}
                  className="rounded p-1 text-ink-muted hover:text-accent transition-colors"
                >
                  <Icon name="edit" size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => run(() => deleteCable({ id: cable.id }))}
                  aria-label={`Unplug the cable from ${cable.a.deviceName} ${cable.a.portLabel}`}
                  className="rounded p-1 text-ink-muted hover:text-danger transition-colors"
                >
                  <Icon name="trash" size={12} />
                </button>
              </div>

              {editing && draft && (
                <div className="border-t border-hairline p-3 flex flex-col gap-3">
                  <CableForm
                    value={draft}
                    onChange={setDraft}
                    types={fittingTypes(endOf(cable.a, cable.aAdapter), endOf(cable.b, cable.bAdapter))}
                    idPrefix={`ce-${cable.id}`}
                  />
                  <div className="flex justify-end gap-2">
                    <Button size="sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => saveEdit(cable)}
                      disabled={pending}
                    >
                      Save cable
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Types that fit a cable's ends, with or without the adapters on them. */
export function fittingTypes(a: CableEnd, b: CableEnd): CableType[] {
  const withAdapters = typesBetween(a, b);
  const bare = typesBetween({ ...a, adapter: null }, { ...b, adapter: null });
  return [...new Set([...withAdapters, ...bare])];
}

function EndLabel({ end, adapter }: { end: CableEndpoint; adapter: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 text-xs text-ink">
      <span className="truncate max-w-40">{end.deviceName}</span>
      <span className="font-mono text-[10px] text-ink-muted truncate max-w-28">
        {end.portLabel}
      </span>
      {adapter && <Badge tone="accent">{adapterLabel(adapter)}</Badge>}
    </span>
  );
}

function formatLength(cm: number): string {
  return cm >= 100 ? `${Number((cm / 100).toFixed(1))} m` : `${cm} cm`;
}
