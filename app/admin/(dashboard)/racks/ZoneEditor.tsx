"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { deleteZone, reorderZones, saveZone } from "@/lib/actions/lab";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, Notice } from "@/components/ui/Primitives";

/**
 * Zones: which part of the building a rack stands in.
 *
 * The rack settings form has always offered a zone picker, gated on there being
 * at least one zone — and with nothing able to create one, that gate never
 * opened. A zone is only a name and a sentence, so this stays deliberately
 * small; the interesting part is that racks can now be grouped at all.
 */

export interface ZoneRow {
  id: string;
  name: string;
  description: string;
  rackCount: number;
}

export function ZoneEditor({ zones }: { zones: ZoneRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState({ name: "", description: "" });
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

  function close() {
    setAdding(false);
    setEditingId(null);
    setDraft({ name: "", description: "" });
  }

  function move(index: number, by: -1 | 1) {
    const next = [...zones];
    const target = index + by;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    run(() => reorderZones({ ids: next.map((zone) => zone.id) }));
  }

  const form = (
    <div className="rounded-lg border border-hairline bg-surface-1 p-4 flex flex-col gap-3">
      <h3 className="text-xs font-medium text-ink">
        {editingId ? "Edit zone" : "Add a zone"}
      </h3>
      <Field label="Name" htmlFor="z-name" required>
        <Input
          id="z-name"
          value={draft.name}
          placeholder="Under the stairs"
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </Field>
      <Field
        label="Description"
        htmlFor="z-description"
        hint="Optional — what is different about this part of the building."
      >
        <Textarea
          id="z-description"
          rows={2}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </Field>
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={pending || draft.name.trim() === ""}
          onClick={() =>
            run(
              () =>
                saveZone(editingId ? { ...draft, id: editingId } : draft),
              close,
            )
          }
        >
          {pending ? "Saving…" : editingId ? "Save changes" : "Add zone"}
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
          <Button onClick={() => setAdding(true)}>
            <Icon name="plus" size={13} />
            Add a zone
          </Button>
        </div>
      )}

      {(adding || editingId) && form}

      {zones.length === 0 && !adding ? (
        <p className="text-xs text-ink-muted">
          No zones yet. Add one and each rack can say which part of the building
          it stands in.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {zones.map((zone, index) => (
            <li
              key={zone.id}
              className="rounded-lg border border-hairline bg-surface-1 p-3"
            >
              <div className="flex items-start gap-2 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-sm text-ink font-medium">
                      {zone.name}
                    </span>
                    <Badge>
                      {zone.rackCount}{" "}
                      {zone.rackCount === 1 ? "rack" : "racks"}
                    </Badge>
                  </div>
                  {zone.description && (
                    <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                      {zone.description}
                    </p>
                  )}
                </div>

                <div className="flex gap-1 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => move(index, -1)}
                    disabled={pending || index === 0}
                    aria-label={`Move ${zone.name} up`}
                  >
                    <Icon name="chevronUp" size={12} />
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => move(index, 1)}
                    disabled={pending || index === zones.length - 1}
                    aria-label={`Move ${zone.name} down`}
                  >
                    <Icon name="chevronDown" size={12} />
                  </Button>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      setDraft({
                        name: zone.name,
                        description: zone.description,
                      });
                      setAdding(false);
                      setEditingId(zone.id);
                    }}
                  >
                    Edit {zone.name}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={pending}
                    onClick={() => setConfirmDelete(zone.id)}
                    aria-label={`Delete ${zone.name}`}
                  >
                    <Icon name="trash" size={12} />
                  </Button>
                </div>
              </div>

              {confirmDelete === zone.id && (
                <div className="mt-3 rounded border border-danger/30 bg-danger/5 p-2 flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-ink-secondary">
                    {zone.rackCount === 0
                      ? `Delete ${zone.name}?`
                      : `Delete ${zone.name}? Its ${zone.rackCount} ${
                          zone.rackCount === 1 ? "rack stays" : "racks stay"
                        } put, with no zone.`}
                  </span>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={pending}
                    onClick={() =>
                      run(() => deleteZone({ id: zone.id }), () =>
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
