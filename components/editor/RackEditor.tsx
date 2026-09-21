"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  addDeviceFromCatalog,
  deleteDevice,
  moveDevice,
  saveDevice,
  setDeviceParent,
} from "@/lib/actions/lab";
import type { CatalogModel } from "@/lib/catalog/schema";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { asWidthFraction, canHostChildren } from "@/lib/specs/deviceTypes";
import {
  addFaceAt,
  buildOccupancy,
  describeBlockers,
  freeRunAt,
  occupantsAt,
} from "@/lib/editor/occupancy";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";
import { DevicePalette } from "./DevicePalette";
import { DeviceInspector, type DeviceDraft } from "./DeviceInspector";
import { EditableRack } from "./EditableRack";

/**
 * The rack editing workspace: palette on the left, rack in the middle,
 * inspector on the right.
 *
 * Every mutation goes through a server action and then refreshes from the
 * server rather than patching local state — with placement rules enforced on
 * both sides, a local guess that disagreed with the server would be worse than
 * a round trip that takes a few milliseconds against a local SQLite file.
 */

export interface RackEditorProps {
  rack: LabRack;
  models: CatalogModel[];
}

export function RackEditor({ rack, models }: RackEditorProps) {
  const router = useRouter();

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [face, setFace] = React.useState<"front" | "rear">("front");
  const [uPx, setUPx] = React.useState(30);
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  /**
   * What the palette will add to next: a rack unit, or a device that carries
   * other devices. Adding a HAT has nothing to do with a unit number, so the
   * target has to be able to be either.
   */
  const [addTarget, setAddTarget] = React.useState<
    { kind: "unit"; uStart: number } | { kind: "host"; deviceId: string } | null
  >(null);
  const addAtUnit = addTarget?.kind === "unit" ? addTarget.uStart : null;

  const devices = React.useMemo(() => {
    const flat: LabDevice[] = [];
    const walk = (list: LabDevice[]) => {
      for (const device of list) {
        flat.push(device);
        walk(device.children);
      }
    };
    walk(rack.devices);
    return flat;
  }, [rack.devices]);

  const selected = devices.find((device) => device.id === selectedId) ?? null;
  const hosts = devices.filter((d) => canHostChildren(d.typeSlug));
  const addHost =
    addTarget?.kind === "host"
      ? (devices.find((d) => d.id === addTarget.deviceId) ?? null)
      : null;

  /**
   * In the rack but not on rails: detached from a host, or added when no run
   * was tall enough. Only rack-mounted devices with a unit are drawn in the
   * rack, so without this they could not be selected again.
   */
  const unplaced = devices.filter(
    (d) => d.parentDeviceId == null && d.uStart == null,
  );

  // With a unit picked, the palette can say up front what will not go there
  // rather than letting the server refuse it after the click. The headline
  // figure is for a full-width device; `fitsAt` re-asks per model, so a
  // half-width switch can still sit beside another one.
  const occupancy = React.useMemo(
    () => buildOccupancy(rack, devices),
    [rack, devices],
  );

  // Which side of the unit a device added here would take. Normally "both",
  // but a unit whose other face is already spoken for — a rear-mounted PDU
  // under a front-mounted patch panel — still accepts one on the free side.
  const addFace =
    addAtUnit == null
      ? null
      : addFaceAt(
          rack,
          occupancy,
          addAtUnit,
          { uHeight: 1, widthFraction: "full" },
          face,
        );

  const freeAtTarget =
    addAtUnit == null
      ? null
      : freeRunAt(rack, occupancy, addAtUnit, {
          widthFraction: "full",
          face: addFace ?? "both",
        });

  const fitsAt = React.useCallback(
    (uHeight: number, widthFraction: string) => {
      if (addAtUnit == null || uHeight < 1) return true;
      return (
        addFaceAt(
          rack,
          occupancy,
          addAtUnit,
          { uHeight, widthFraction: asWidthFraction(widthFraction) },
          face,
        ) !== null
      );
    },
    [addAtUnit, rack, occupancy, face],
  );

  /** What already holds the other side of the targeted unit, if anything. */
  const otherFaceBlocker =
    addAtUnit == null || addFace == null || addFace === "both"
      ? null
      : describeBlockers(occupantsAt(occupancy, addAtUnit), devices);

  function run<T>(
    action: () => Promise<
      { ok: true; data: T } | { ok: false; error: string }
    >,
    after?: (data: T) => void,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        after?.(result.data);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function handleMove(deviceId: string, uStart: number) {
    run(() => moveDevice({ id: deviceId, rackId: rack.id, uStart }));
  }

  function handleAdd(model: CatalogModel | null, typeSlug: string) {
    run(
      () =>
        addDeviceFromCatalog({
          rackId: rack.id,
          catalogModelId: model?.slug ?? null,
          typeSlug,
          uStart: addAtUnit,
          parentDeviceId: addHost?.id ?? null,
          // The server resolves the actual face; this only says which side of
          // the rack is on screen, so a device added from the front of a unit
          // whose rear is taken lands on the front.
          preferredFace: face,
        }),
      (data) => {
        setSelectedId(data.id);
        setAddTarget(null);
        // A device mounted on something was never looking for a unit.
        if (!data.placed && addHost == null) {
          setError(
            "Added, but there was no free run tall enough — set its position in the inspector.",
          );
        }
      },
    );
  }

  function handleSave(draft: DeviceDraft) {
    run(() =>
      saveDevice({
        ...draft,
        rackId: draft.rackId ?? rack.id,
      }),
    );
  }

  function handleDetach(deviceId: string) {
    run(() => setDeviceParent({ id: deviceId, parentDeviceId: null }));
  }

  function handleDelete() {
    if (!selected) return;
    run(() => deleteDevice({ id: selected.id }), () => setSelectedId(null));
  }

  return (
    <div className="flex flex-col gap-3 min-h-0">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-md border border-hairline overflow-hidden"
          role="group"
          aria-label="Rack face"
        >
          {(["front", "rear"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFace(value)}
              aria-pressed={face === value}
              className={cn(
                "px-3 h-8 text-xs capitalize transition-colors",
                face === value
                  ? "bg-accent text-accent-contrast font-medium"
                  : "bg-surface-1 text-ink-secondary hover:bg-surface-2",
              )}
            >
              {value}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-md border border-hairline overflow-hidden">
          <button
            type="button"
            onClick={() => setUPx((v) => Math.max(14, v - 4))}
            aria-label="Zoom out"
            className="h-8 w-8 flex items-center justify-center bg-surface-1 text-ink-secondary hover:bg-surface-2"
          >
            <Icon name="zoomOut" size={14} />
          </button>
          <button
            type="button"
            onClick={() => setUPx((v) => Math.min(52, v + 4))}
            aria-label="Zoom in"
            className="h-8 w-8 flex items-center justify-center bg-surface-1 text-ink-secondary hover:bg-surface-2 border-l border-hairline"
          >
            <Icon name="zoomIn" size={14} />
          </button>
        </div>

        {pending && (
          <span className="text-xs text-ink-muted">Saving…</span>
        )}

        <p className="text-[11px] text-ink-muted ml-auto hidden md:block">
          Drag a device to move it, or focus it and use the arrow keys.
        </p>
      </div>

      {error && (
        <Notice tone="warning">
          {error}
          <button
            type="button"
            onClick={() => setError(null)}
            className="ml-2 underline"
          >
            Dismiss
          </button>
        </Notice>
      )}

      {addHost != null && (
        <Notice tone="info">
          Choose something from the catalogue to mount on {addHost.name}.
          <button
            type="button"
            onClick={() => setAddTarget(null)}
            className="ml-2 underline"
          >
            Cancel
          </button>
        </Notice>
      )}

      {addAtUnit != null && (
        <Notice tone="info">
          Choose something from the catalogue to put at U{addAtUnit}
          {freeAtTarget != null &&
            (freeAtTarget > 0
              ? ` — ${freeAtTarget}U free here.`
              : " — nothing fits here.")}
          {/* Says why the unit looks empty but only half accepts a device. */}
          {addFace != null && addFace !== "both" && (
            <span className="block mt-0.5 text-[11px]">
              U{addAtUnit} is free on the {addFace} only
              {otherFaceBlocker ? ` — ${otherFaceBlocker}` : ""}. It will be
              mounted {addFace}-facing.
            </span>
          )}
          <button
            type="button"
            onClick={() => setAddTarget(null)}
            className="ml-2 underline"
          >
            Cancel
          </button>
        </Notice>
      )}

      <div className="grid lg:grid-cols-[16rem_1fr_22rem] gap-4 min-h-0">
        <aside className="rounded-lg border border-hairline bg-surface-1 p-3 min-h-0 max-h-[36rem] flex flex-col order-2 lg:order-1">
          <DevicePalette
            models={models}
            onPick={handleAdd}
            disabled={pending}
            // Nothing mounted on a host needs a free run, so the U-height
            // greying is off for a host target.
            fitsAt={addAtUnit != null ? fitsAt : undefined}
            targetUnit={addAtUnit}
            targetLabel={
              addHost != null
                ? addHost.name
                : addAtUnit != null
                  ? `${rack.name} at U${addAtUnit}`
                  : rack.name
            }
            focusToken={addTarget == null ? null : JSON.stringify(addTarget)}
          />
        </aside>

        <div className="rounded-lg border border-hairline bg-surface-0 p-4 overflow-auto order-1 lg:order-2 flex flex-col items-center gap-3">
          <EditableRack
            rack={rack}
            face={face}
            uPx={uPx}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onMove={handleMove}
            onAddAt={(uStart) => setAddTarget({ kind: "unit", uStart })}
            onAddTo={(deviceId) => setAddTarget({ kind: "host", deviceId })}
            pending={pending}
          />

          {/* Devices in this rack that are not on rails and not carried by
              anything. Nothing else draws them, so this is the only way back
              to one after it is detached or fails to find a free run. */}
          {unplaced.length > 0 && (
            <div className="w-full max-w-md">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                Not placed ({unplaced.length})
              </h3>
              <ul className="flex flex-wrap gap-1">
                {unplaced.map((device) => (
                  <li key={device.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(device.id)}
                      aria-pressed={selectedId === device.id}
                      className={cn(
                        "flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors",
                        "border-dashed border-hairline bg-surface-1 hover:border-accent/50",
                        "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
                        selectedId === device.id && "border-accent ring-1 ring-accent/30",
                      )}
                    >
                      <Icon
                        name={iconForDeviceType(device.typeSlug)}
                        size={11}
                        className="text-ink-muted"
                      />
                      <span className="text-ink truncate max-w-[10rem]">
                        {device.name}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <aside className="rounded-lg border border-hairline bg-surface-1 min-h-0 max-h-[36rem] order-3">
          {selected ? (
            <DeviceInspector
              key={selected.id}
              device={selected}
              rack={rack}
              hosts={hosts}
              allDevices={devices}
              saving={pending}
              error={null}
              onSave={handleSave}
              onDelete={handleDelete}
              onClose={() => setSelectedId(null)}
              onSelectDevice={setSelectedId}
              onAddTo={(deviceId) => setAddTarget({ kind: "host", deviceId })}
              onDetach={handleDetach}
              onEditPorts={() => router.push(`/admin/network?device=${selected.id}`)}
              onEditSoftware={() =>
                router.push(`/admin/network?device=${selected.id}&tab=software`)
              }
            />
          ) : (
            <div className="p-6 text-center flex flex-col items-center justify-center h-full gap-2">
              <Icon name="server" size={24} className="text-ink-muted" />
              <p className="text-xs text-ink-muted leading-relaxed">
                Select something in the rack to edit it, or pick a unit number to
                add hardware there.
              </p>
              {devices.length === 0 && (
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => setAddTarget({ kind: "unit", uStart: rack.uHeight })}
                >
                  Add the first device
                </Button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
