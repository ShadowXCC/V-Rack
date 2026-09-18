"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  captureEra,
  deleteEra,
  restoreEra,
  updateEra,
} from "@/lib/actions/content";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea, Toggle } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";

/**
 * Era management.
 *
 * Eras are fully editable — the label, the date and the write-up can all be
 * changed, and an era can be backdated to before this instance existed. What
 * cannot be typed in by hand is the captured hardware: that comes from
 * capturing the live lab, and the way to author a past era is to build it,
 * capture it with the date you want, then restore whatever you had.
 */

export interface EraSummary {
  id: string;
  label: string;
  occurredAt: string;
  summaryMarkdown: string;
  isPublic: boolean;
  deviceCount: number;
  rackCount: number;
  readable: boolean;
}

export function TimelineEditor({ eras }: { eras: EraSummary[] }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [capturing, setCapturing] = React.useState(false);
  const [editing, setEditing] = React.useState<EraSummary | null>(null);
  const [confirmRestore, setConfirmRestore] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<string | null>(null);

  const [newEra, setNewEra] = React.useState({
    label: "",
    occurredAt: new Date().toISOString().slice(0, 10),
    summaryMarkdown: "",
    isPublic: true,
  });

  function run<T>(
    action: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
    onDone?: () => void,
  ) {
    setError(null);
    setMessage(null);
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

  return (
    <div className="flex flex-col gap-4">
      {error && <Notice tone="danger">{error}</Notice>}
      {message && <Notice tone="success">{message}</Notice>}

      {!capturing && !editing && (
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => setCapturing(true)}>
            <Icon name="history" size={13} />
            Capture this moment
          </Button>
        </div>
      )}

      {capturing && (
        <div className="rounded-lg border border-hairline bg-surface-1 p-4 flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-ink">Capture an era</h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Saves the lab exactly as it stands now. Set the date to whenever this
            configuration was actually true — backdating is the point.
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Name" htmlFor="e-label" required>
              <Input
                id="e-label"
                value={newEra.label}
                placeholder="The 10G rebuild"
                onChange={(e) => setNewEra({ ...newEra, label: e.target.value })}
              />
            </Field>
            <Field label="Date" htmlFor="e-date">
              <Input
                id="e-date"
                type="date"
                mono
                value={newEra.occurredAt}
                onChange={(e) =>
                  setNewEra({ ...newEra, occurredAt: e.target.value })
                }
              />
            </Field>
          </div>
          <Field label="What changed" htmlFor="e-summary" hint="Markdown.">
            <Textarea
              id="e-summary"
              rows={5}
              value={newEra.summaryMarkdown}
              onChange={(e) =>
                setNewEra({ ...newEra, summaryMarkdown: e.target.value })
              }
            />
          </Field>
          <Toggle
            checked={newEra.isPublic}
            onChange={(value) => setNewEra({ ...newEra, isPublic: value })}
            label="Show on the public timeline"
          />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setCapturing(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={pending || !newEra.label.trim()}
              onClick={() =>
                run(
                  () =>
                    captureEra({
                      ...newEra,
                      occurredAt: new Date(newEra.occurredAt).toISOString(),
                    }),
                  () => {
                    setCapturing(false);
                    setNewEra({
                      label: "",
                      occurredAt: new Date().toISOString().slice(0, 10),
                      summaryMarkdown: "",
                      isPublic: true,
                    });
                    setMessage("Era captured.");
                  },
                )
              }
            >
              {pending ? "Capturing…" : "Capture"}
            </Button>
          </div>
        </div>
      )}

      {editing && (
        <div className="rounded-lg border border-hairline bg-surface-1 p-4 flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-ink">Edit era</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Name" htmlFor="ee-label" required>
              <Input
                id="ee-label"
                value={editing.label}
                onChange={(e) =>
                  setEditing({ ...editing, label: e.target.value })
                }
              />
            </Field>
            <Field label="Date" htmlFor="ee-date">
              <Input
                id="ee-date"
                type="date"
                mono
                value={editing.occurredAt.slice(0, 10)}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    occurredAt: new Date(e.target.value).toISOString(),
                  })
                }
              />
            </Field>
          </div>
          <Field label="What changed" htmlFor="ee-summary">
            <Textarea
              id="ee-summary"
              rows={6}
              value={editing.summaryMarkdown}
              onChange={(e) =>
                setEditing({ ...editing, summaryMarkdown: e.target.value })
              }
            />
          </Field>
          <Toggle
            checked={editing.isPublic}
            onChange={(value) => setEditing({ ...editing, isPublic: value })}
            label="Show on the public timeline"
          />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    updateEra({
                      id: editing.id,
                      label: editing.label,
                      occurredAt: editing.occurredAt,
                      summaryMarkdown: editing.summaryMarkdown,
                      isPublic: editing.isPublic,
                    }),
                  () => {
                    setEditing(null);
                    setMessage("Era updated.");
                  },
                )
              }
            >
              Save era
            </Button>
          </div>
        </div>
      )}

      {eras.length === 0 && !capturing ? (
        <EmptyState
          icon={<Icon name="history" size={26} />}
          title="No eras recorded"
          description="Capture the lab as it stands to start the record. Do it again whenever something significant changes, and the public timeline writes itself."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {eras.map((era) => (
            <li
              key={era.id}
              className="rounded-lg border border-hairline bg-surface-1 p-3"
            >
              <div className="flex items-start gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm text-ink">{era.label}</span>
                    {!era.isPublic && <Badge tone="warning">Hidden</Badge>}
                    {!era.readable && <Badge tone="danger">Unreadable</Badge>}
                  </div>
                  <p className="text-[11px] text-ink-muted font-mono mt-0.5">
                    {new Date(era.occurredAt).toLocaleDateString()} ·{" "}
                    {era.rackCount} racks · {era.deviceCount} devices
                  </p>
                </div>

                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => setEditing(era)}>
                    <Icon name="edit" size={12} />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setConfirmRestore(era.id)}
                    disabled={!era.readable}
                  >
                    Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setConfirmDelete(era.id)}
                    aria-label={`Delete ${era.label}`}
                  >
                    <Icon name="trash" size={12} />
                  </Button>
                </div>
              </div>

              {confirmRestore === era.id && (
                <Notice tone="warning" className="mt-3">
                  <p className="mb-2">
                    This replaces the live lab with this era. The current state
                    is captured first, so you can get back to it.
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setConfirmRestore(null)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => restoreEra({ id: era.id }),
                          () => {
                            setConfirmRestore(null);
                            setMessage(`Restored "${era.label}" over the live lab.`);
                          },
                        )
                      }
                    >
                      Restore this era
                    </Button>
                  </div>
                </Notice>
              )}

              {confirmDelete === era.id && (
                <Notice tone="danger" className="mt-3">
                  <p className="mb-2">Delete this era permanently?</p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setConfirmDelete(null)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => deleteEra({ id: era.id }),
                          () => setConfirmDelete(null),
                        )
                      }
                    >
                      Delete
                    </Button>
                  </div>
                </Notice>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
