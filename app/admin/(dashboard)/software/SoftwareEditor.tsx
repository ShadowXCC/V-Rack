"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { deleteWorkload, saveWorkload } from "@/lib/actions/lab";
import { SOFTWARE_KINDS, type CatalogSoftware } from "@/lib/catalog/schema";
import { deviceType } from "@/lib/specs/deviceTypes";
import {
  flattenWorkloads,
  isRunnable,
  type LabDevice,
  type LabWorkload,
} from "@/lib/lab/types";
import { DevicePicker } from "@/components/admin/DevicePicker";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Toggle } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";

/**
 * The software stack, per device.
 *
 * Software used to be a third tab on the network page, which meant answering
 * "what does this run" through a form about cabling. It nests arbitrarily
 * deep — hypervisor, VM, container runtime, service — and that shape is what
 * the floor panel, the stats and the public software page all draw.
 */

const KIND_LABELS: Record<LabWorkload["kind"], string> = {
  os: "Operating system",
  hypervisor: "Hypervisor",
  vm: "Virtual machine",
  container: "Container runtime",
  service: "Service",
};

interface Draft {
  /** Which catalogue entry filled this in, so the picker can show it back. */
  catalogSlug: string;
  kind: LabWorkload["kind"];
  name: string;
  vendor: string;
  version: string;
  role: string;
  url: string;
  /**
   * Numbers are held as strings: the action rejects anything not strictly
   * positive, and a half-typed "1e" through `Number()` is `NaN`, which would
   * land straight back in the input's value.
   */
  vcpu: string;
  ramMb: string;
  diskGb: string;
  parentWorkloadId: string | null;
  isPublic: boolean;
}

type EditTarget = { mode: "add" } | { mode: "edit"; id: string } | null;

function emptyDraft(): Draft {
  return {
    catalogSlug: "",
    kind: "service",
    name: "",
    vendor: "",
    version: "",
    role: "",
    url: "",
    vcpu: "",
    ramMb: "",
    diskGb: "",
    parentWorkloadId: null,
    isPublic: true,
  };
}

function draftFromWorkload(workload: LabWorkload): Draft {
  return {
    // Nothing records which catalogue entry a saved row came from, so editing
    // starts from "not in the catalogue" and the picker is a prefill action.
    catalogSlug: "",
    kind: workload.kind,
    name: workload.name,
    vendor: workload.vendor,
    version: workload.version,
    role: workload.role,
    url: workload.url,
    vcpu: workload.vcpu?.toString() ?? "",
    ramMb: workload.ramMb?.toString() ?? "",
    diskGb: workload.diskGb?.toString() ?? "",
    parentWorkloadId: workload.parentWorkloadId,
    isPublic: workload.isPublic,
  };
}

/** Empty, zero and nonsense all mean "not recorded", never a rejected save. */
function positive(value: string): number | null {
  const n = Number(value.trim());
  return value.trim() === "" || !Number.isFinite(n) || n <= 0 ? null : n;
}

function positiveInt(value: string): number | null {
  const n = positive(value);
  return n === null ? null : Math.round(n);
}

export interface SoftwareEditorProps {
  devices: LabDevice[];
  racks: { id: string; name: string }[];
  catalog: CatalogSoftware[];
  initialDeviceId: string | null;
}

export function SoftwareEditor({
  devices,
  racks,
  catalog,
  initialDeviceId,
}: SoftwareEditorProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  /**
   * Devices this page has anything to say about.
   *
   * A blanking panel runs nothing, so it is not something you install software
   * on. Anything that already has rows stays, though — hiding it would strand
   * data the public site still draws.
   */
  const runnable = React.useMemo(() => devices.filter(isRunnable), [devices]);

  const [deviceId, setDeviceId] = React.useState<string | null>(
    // A `?device=` link can point at a shelf, and landing on one would show an
    // editor with nothing in it and no way to tell why.
    (initialDeviceId && runnable.some((d) => d.id === initialDeviceId)
      ? initialDeviceId
      : null) ??
      runnable[0]?.id ??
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
    if (initialDeviceId && runnable.some((d) => d.id === initialDeviceId)) {
      setDeviceId(initialDeviceId);
    }
  }

  const device = runnable.find((d) => d.id === deviceId) ?? null;
  const rackName = (id: string | null) =>
    racks.find((r) => r.id === id)?.name ?? "Not racked";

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

  if (runnable.length === 0) {
    return (
      <EmptyState
        icon={<Icon name="layers" size={26} />}
        title="Nothing runs software yet"
        description="Add a server, a NAS, a Pi — anything that boots — and its stack goes here."
      />
    );
  }

  return (
    <div className="grid lg:grid-cols-[15rem_1fr] gap-4">
      <DevicePicker
        devices={runnable}
        selectedId={deviceId}
        onSelect={setDeviceId}
        label="Devices that run software"
        meta={(d) => {
          const count = flattenWorkloads(d.workloads).length;
          if (count === 0) return null;
          return (
            <span className="text-[10px] font-mono text-ink-muted shrink-0">
              {count}
            </span>
          );
        }}
      />

      <div className="min-w-0">
        {error && (
          <Notice tone="danger" className="mb-3">
            {error}
          </Notice>
        )}

        {device && (
          <>
            <div className="flex items-baseline gap-2 mb-3 flex-wrap">
              <h2 className="text-sm font-semibold text-ink">{device.name}</h2>
              <span className="text-xs text-ink-muted">
                {rackName(device.rackId)}
              </span>
            </div>

            {!deviceType(device.typeSlug).hasSoftware && (
              <Notice tone="warning" className="mb-3">
                A {deviceType(device.typeSlug).label.toLowerCase()} does not run
                software. This is left over from an earlier edit or an import.
              </Notice>
            )}

            <SoftwareStack
              key={device.id}
              device={device}
              catalog={catalog}
              pending={pending}
              onSave={(input, after) => run(() => saveWorkload(input), after)}
              onDelete={(id) => run(() => deleteWorkload({ id }))}
            />
          </>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function SoftwareStack({
  device,
  catalog,
  pending,
  onSave,
  onDelete,
}: {
  device: LabDevice;
  catalog: CatalogSoftware[];
  pending: boolean;
  onSave: (
    input: Parameters<typeof saveWorkload>[0],
    after?: () => void,
  ) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = React.useState<EditTarget>(null);
  const [draft, setDraft] = React.useState<Draft>(emptyDraft);
  const [showMore, setShowMore] = React.useState(false);

  const flat = flattenTree(device.workloads);

  /**
   * Parents that would make a cycle.
   *
   * `lib/lab/query.ts` builds the tree by "a row with a resolvable parent is a
   * child, otherwise a root" — so every row in a cycle keeps a resolvable
   * parent and none of them ever becomes a root. The whole loop and everything
   * under it would vanish from every view at once while staying in the
   * database, unreachable. This filter is what stops that.
   */
  const bannedParentIds = React.useMemo(() => {
    if (editing?.mode !== "edit") return new Set<string>();
    const current = flat.find((w) => w.id === editing.id);
    // `flattenWorkloads` includes the root, so self-nesting is covered too.
    return new Set(current ? flattenWorkloads([current]).map((w) => w.id) : []);
  }, [editing, flat]);

  function startAdd() {
    setDraft(emptyDraft());
    setShowMore(false);
    setEditing({ mode: "add" });
  }

  function startEdit(workload: LabWorkload) {
    setDraft(draftFromWorkload(workload));
    // Opened collapsed, an edit would look like it had lost the eight vCPU
    // someone recorded.
    setShowMore(
      Boolean(
        workload.vcpu || workload.ramMb || workload.diskGb || workload.url,
      ),
    );
    setEditing({ mode: "edit", id: workload.id });
  }

  function submit() {
    if (!editing) return;
    onSave(
      {
        id: editing.mode === "edit" ? editing.id : undefined,
        deviceId: device.id,
        parentWorkloadId: draft.parentWorkloadId,
        kind: draft.kind,
        name: draft.name,
        vendor: draft.vendor,
        version: draft.version,
        role: draft.role,
        url: draft.url,
        vcpu: positiveInt(draft.vcpu),
        ramMb: positiveInt(draft.ramMb),
        diskGb: positive(draft.diskGb),
        isPublic: draft.isPublic,
      },
      () => setEditing(null),
    );
  }

  const form = (
    <WorkloadForm
      draft={draft}
      setDraft={setDraft}
      catalog={catalog}
      parents={flat.filter((w) => !bannedParentIds.has(w.id))}
      showMore={showMore}
      setShowMore={setShowMore}
      pending={pending}
      submitLabel={editing?.mode === "edit" ? "Save changes" : "Add"}
      onCancel={() => setEditing(null)}
      onSubmit={submit}
    />
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <p className="text-xs text-ink-muted flex-1 leading-relaxed">
          Nest things the way they actually run: a hypervisor holds VMs, a VM
          holds a container runtime, the runtime holds services.
        </p>
        <Button size="sm" onClick={startAdd} disabled={editing?.mode === "add"}>
          <Icon name="plus" size={12} />
          Add
        </Button>
      </div>

      {editing?.mode === "add" && form}

      {flat.length === 0 ? (
        <p className="text-xs text-ink-muted">Nothing recorded yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {flat.map((w) => (
            <li key={w.id} style={{ marginLeft: w.depth * 16 }}>
              {editing?.mode === "edit" && editing.id === w.id ? (
                form
              ) : (
                <div className="flex items-center gap-2 rounded border border-hairline bg-surface-1 px-2.5 py-1.5">
                  <span className="text-xs text-ink truncate">{w.name}</span>
                  {w.vendor && !w.name.startsWith(w.vendor) && (
                    <span className="text-[10px] text-ink-muted shrink-0">
                      {w.vendor}
                    </span>
                  )}
                  <span className="text-[10px] text-ink-muted truncate flex-1">
                    {w.role}
                  </span>
                  {w.url && (
                    <a
                      href={w.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label={`Open ${w.name}`}
                      className="rounded p-1 text-ink-muted hover:text-accent transition-colors"
                    >
                      <Icon name="external" size={12} />
                    </a>
                  )}
                  {w.version && (
                    <span className="text-[10px] font-mono text-ink-muted shrink-0">
                      {w.version}
                    </span>
                  )}
                  <Badge>{w.kind}</Badge>
                  {!w.isPublic && <Badge tone="warning">Hidden</Badge>}
                  <button
                    type="button"
                    onClick={() => startEdit(w)}
                    aria-label={`Edit ${w.name}`}
                    className="rounded p-1 text-ink-muted hover:text-accent transition-colors"
                  >
                    <Icon name="edit" size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(w.id)}
                    aria-label={`Delete ${w.name}`}
                    className="rounded p-1 text-ink-muted hover:text-danger transition-colors"
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function WorkloadForm({
  draft,
  setDraft,
  catalog,
  parents,
  showMore,
  setShowMore,
  pending,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  catalog: CatalogSoftware[];
  parents: (LabWorkload & { depth: number })[];
  showMore: boolean;
  setShowMore: (value: boolean) => void;
  pending: boolean;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const picked = catalog.find((c) => c.slug === draft.catalogSlug) ?? null;

  function applyCatalog(slug: string) {
    const entry = catalog.find((c) => c.slug === slug);
    if (!entry) {
      setDraft((d) => ({ ...d, catalogSlug: "" }));
      return;
    }
    setDraft((d) => ({
      ...d,
      catalogSlug: slug,
      kind: entry.kind,
      name: entry.name,
      vendor: entry.vendor,
      role: entry.role,
      url: entry.url ?? "",
      // Newest first, per the catalogue schema.
      version: entry.versions[0] ?? "",
    }));
  }

  return (
    <div className="rounded-lg border border-hairline bg-surface-1 p-3 flex flex-col gap-3">
      <Field
        label="Start from the catalogue"
        htmlFor="w-cat"
        hint="Optional. Fills in the name, vendor, role and a version to pick from — every field stays editable."
      >
        <Select
          id="w-cat"
          value={draft.catalogSlug}
          onChange={(e) => applyCatalog(e.target.value)}
        >
          <option value="">Not in the catalogue</option>
          {SOFTWARE_KINDS.map((kind) => {
            const entries = catalog.filter((c) => c.kind === kind);
            // Nothing is catalogued under "vm", so the group never appears.
            if (entries.length === 0) return null;
            return (
              <optgroup key={kind} label={KIND_LABELS[kind]}>
                {entries.map((entry) => (
                  <option key={entry.slug} value={entry.slug}>
                    {entry.name}
                    {entry.role ? ` — ${entry.role}` : ""}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </Select>
      </Field>

      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Name" htmlFor="w-name" required>
          <Input
            id="w-name"
            value={draft.name}
            placeholder="Proxmox VE"
            // Typing over a catalogue name means this is no longer that entry.
            onChange={(e) =>
              setDraft({ ...draft, name: e.target.value, catalogSlug: "" })
            }
          />
        </Field>
        <Field label="Vendor" htmlFor="w-vendor">
          <Input
            id="w-vendor"
            value={draft.vendor}
            placeholder="Proxmox"
            onChange={(e) => setDraft({ ...draft, vendor: e.target.value })}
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
                catalogSlug: "",
              })
            }
          >
            {SOFTWARE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Version" htmlFor="w-ver">
          <Input
            id="w-ver"
            mono
            list="w-versions"
            value={draft.version}
            onChange={(e) => setDraft({ ...draft, version: e.target.value })}
          />
          {/* Suggestions, not a closed list — free text is always allowed. */}
          <datalist id="w-versions">
            {picked?.versions.map((version) => (
              <option key={version} value={version} />
            ))}
          </datalist>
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
              setDraft({ ...draft, parentWorkloadId: e.target.value || null })
            }
          >
            <option value="">Directly on the hardware</option>
            {parents.map((w) => (
              <option key={w.id} value={w.id}>
                {"— ".repeat(w.depth)}
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setShowMore(!showMore)}
          aria-expanded={showMore}
        >
          <Icon name={showMore ? "chevronUp" : "chevronDown"} size={12} />
          Resources and link
        </Button>
      </div>

      {showMore && (
        <div className="grid sm:grid-cols-4 gap-3">
          <Field label="vCPU" htmlFor="w-vcpu">
            <Input
              id="w-vcpu"
              type="number"
              min={1}
              mono
              value={draft.vcpu}
              onChange={(e) => setDraft({ ...draft, vcpu: e.target.value })}
            />
          </Field>
          <Field label="RAM (MB)" htmlFor="w-ram" hint="8192 for 8 GB">
            <Input
              id="w-ram"
              type="number"
              min={1}
              mono
              value={draft.ramMb}
              onChange={(e) => setDraft({ ...draft, ramMb: e.target.value })}
            />
          </Field>
          <Field label="Disk (GB)" htmlFor="w-disk">
            <Input
              id="w-disk"
              type="number"
              min={0}
              step="0.1"
              mono
              value={draft.diskGb}
              onChange={(e) => setDraft({ ...draft, diskGb: e.target.value })}
            />
          </Field>
          <Field
            label="URL"
            htmlFor="w-url"
            hint="Hidden on the public site when management URLs are."
          >
            <Input
              id="w-url"
              type="url"
              placeholder="https://…"
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            />
          </Field>
        </div>
      )}

      <Toggle
        checked={draft.isPublic}
        onChange={(value) => setDraft({ ...draft, isPublic: value })}
        label="Show publicly"
      />

      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={pending || !draft.name.trim()}
          onClick={onSubmit}
        >
          {submitLabel}
        </Button>
      </div>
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
