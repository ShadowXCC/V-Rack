"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  deleteWanLink,
  reorderWanLinks,
  saveWanLink,
} from "@/lib/actions/lab";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea, Toggle } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";
import { CABLE_MEDIA } from "@/lib/specs/common";

/**
 * The lab's internet connections.
 *
 * A WAN link is not device-scoped the way a port or a cable is — it belongs to
 * the lab, and the handoff port only records where it lands. The topology view,
 * the stats page and the detail panel have all drawn these from the start; this
 * is the form that finally lets one be typed in rather than imported.
 */

export interface WanLinkRow {
  id: string;
  name: string;
  provider: string;
  medium: string;
  downMbps: number | null;
  upMbps: number | null;
  staticIp: boolean;
  monthlyCostCents: number | null;
  handoffPortId: string | null;
  notes: string;
  isPublic: boolean;
}

/** A port a handoff can land on, already labelled with its device. */
export interface HandoffPort {
  id: string;
  label: string;
  deviceName: string;
}

type Draft = Omit<WanLinkRow, "id">;

const BLANK: Draft = {
  name: "",
  provider: "",
  medium: "fiber-os2",
  downMbps: null,
  upMbps: null,
  staticIp: false,
  monthlyCostCents: null,
  handoffPortId: null,
  notes: "",
  isPublic: true,
};

function num(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function WanEditor({
  links,
  ports,
}: {
  links: WanLinkRow[];
  ports: HandoffPort[];
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft>(BLANK);
  const [confirmDelete, setConfirmDelete] = React.useState<string | null>(null);

  function run<T>(
    action: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
    onDone?: () => void,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        onDone?.();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function startAdd() {
    setDraft(BLANK);
    setEditingId(null);
    setAdding(true);
  }

  function startEdit(link: WanLinkRow) {
    const { id: _id, ...rest } = link;
    setDraft(rest);
    setAdding(false);
    setEditingId(link.id);
  }

  function close() {
    setAdding(false);
    setEditingId(null);
    setDraft(BLANK);
  }

  function save() {
    run(
      () => saveWanLink(editingId ? { ...draft, id: editingId } : draft),
      close,
    );
  }

  /** Move a link one place, which is enough ordering for a handful of them. */
  function move(index: number, by: -1 | 1) {
    const next = [...links];
    const target = index + by;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    run(() => reorderWanLinks({ ids: next.map((l) => l.id) }));
  }

  const portLabel = (id: string | null) => {
    if (!id) return null;
    const port = ports.find((p) => p.id === id);
    return port ? `${port.deviceName} · ${port.label}` : "Port since removed";
  };

  const form = (
    <div className="rounded-lg border border-hairline bg-surface-1 p-4 flex flex-col gap-3">
      <h3 className="text-xs font-medium text-ink">
        {editingId ? "Edit connection" : "Add a connection"}
      </h3>

      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Name" htmlFor="w-name" required>
          <Input
            id="w-name"
            value={draft.name}
            placeholder="Fibre to the flat"
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field
          label="Provider"
          htmlFor="w-provider"
          hint="Hidden from visitors by default."
        >
          <Input
            id="w-provider"
            value={draft.provider}
            onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
          />
        </Field>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Down (Mbps)" htmlFor="w-down">
          <Input
            id="w-down"
            type="number"
            mono
            value={draft.downMbps ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, downMbps: num(e.target.value) })
            }
          />
        </Field>
        <Field label="Up (Mbps)" htmlFor="w-up">
          <Input
            id="w-up"
            type="number"
            mono
            value={draft.upMbps ?? ""}
            onChange={(e) => setDraft({ ...draft, upMbps: num(e.target.value) })}
          />
        </Field>
        <Field label="Medium" htmlFor="w-medium">
          <Select
            id="w-medium"
            value={draft.medium}
            onChange={(e) => setDraft({ ...draft, medium: e.target.value })}
          >
            {CABLE_MEDIA.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <Field
          label="Monthly cost (cents)"
          htmlFor="w-cost"
          hint="Hidden from visitors by default."
        >
          <Input
            id="w-cost"
            type="number"
            mono
            value={draft.monthlyCostCents ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, monthlyCostCents: num(e.target.value) })
            }
          />
        </Field>
        <Field
          label="Hands off to"
          htmlFor="w-handoff"
          hint="The port the line actually lands on — an ONT, or the firewall's WAN port."
        >
          <Select
            id="w-handoff"
            value={draft.handoffPortId ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, handoffPortId: e.target.value || null })
            }
          >
            <option value="">Not recorded</option>
            {ports.map((p) => (
              <option key={p.id} value={p.id}>
                {p.deviceName} · {p.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label="Notes" htmlFor="w-notes">
        <Textarea
          id="w-notes"
          rows={2}
          value={draft.notes}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
      </Field>

      <Toggle
        id="w-static"
        checked={draft.staticIp}
        onChange={(v) => setDraft({ ...draft, staticIp: v })}
        label="Static address"
      />
      <Toggle
        id="w-public"
        checked={draft.isPublic}
        onChange={(v) => setDraft({ ...draft, isPublic: v })}
        label="Show on the public site"
        hint="The provider and the cost follow the privacy settings either way."
      />

      <div className="flex gap-2">
        <Button
          variant="primary"
          onClick={save}
          disabled={pending || draft.name.trim() === ""}
        >
          {pending ? "Saving…" : editingId ? "Save changes" : "Add connection"}
        </Button>
        <Button onClick={close} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="danger">{error}</Notice>}

      {!adding && !editingId && (
        <div className="flex justify-end">
          <Button variant="primary" onClick={startAdd}>
            <Icon name="plus" size={13} />
            Add a connection
          </Button>
        </div>
      )}

      {(adding || editingId) && form}

      {links.length === 0 && !adding ? (
        <EmptyState
          title="No internet connections recorded"
          description="Add one and it appears on the topology view, with its speeds in the lab statistics."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {links.map((link, index) => (
            <li
              key={link.id}
              className="rounded-lg border border-hairline bg-surface-1 p-3"
            >
              <div className="flex items-start gap-2 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-sm text-ink font-medium">
                      {link.name}
                    </span>
                    {link.provider && (
                      <span className="text-xs text-ink-muted">
                        {link.provider}
                      </span>
                    )}
                    <Badge>{link.medium}</Badge>
                    {link.staticIp && <Badge tone="accent">Static</Badge>}
                    {!link.isPublic && <Badge tone="neutral">Hidden</Badge>}
                  </div>
                  <p className="text-xs text-ink-muted mt-1 font-mono">
                    {link.downMbps ?? "?"} ↓ / {link.upMbps ?? "?"} ↑ Mbps
                    {portLabel(link.handoffPortId) && (
                      <span className="font-sans">
                        {" "}
                        · {portLabel(link.handoffPortId)}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex gap-1 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => move(index, -1)}
                    disabled={pending || index === 0}
                    aria-label={`Move ${link.name} up`}
                  >
                    <Icon name="chevronUp" size={12} />
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => move(index, 1)}
                    disabled={pending || index === links.length - 1}
                    aria-label={`Move ${link.name} down`}
                  >
                    <Icon name="chevronDown" size={12} />
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => startEdit(link)}
                    disabled={pending}
                  >
                    Edit {link.name}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setConfirmDelete(link.id)}
                    disabled={pending}
                    aria-label={`Delete ${link.name}`}
                  >
                    <Icon name="trash" size={12} />
                  </Button>
                </div>
              </div>

              {confirmDelete === link.id && (
                <div className="mt-3 rounded border border-danger/30 bg-danger/5 p-2 flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-ink-secondary">
                    Delete {link.name}?
                  </span>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={pending}
                    onClick={() =>
                      run(() => deleteWanLink({ id: link.id }), () =>
                        setConfirmDelete(null),
                      )
                    }
                  >
                    Delete
                  </Button>
                  <Button size="sm" onClick={() => setConfirmDelete(null)}>
                    Keep
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
