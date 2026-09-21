"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  addDeviceFromCatalog,
  deleteDevice,
  moveDevice,
  saveDevice,
  saveRack,
  setDeviceParent,
} from "@/lib/actions/lab";
import type { CatalogModel } from "@/lib/catalog/schema";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { asWidthFraction, canHostChildren } from "@/lib/specs/deviceTypes";
import {
  MOUNT_WIDTH_LABELS,
  asMountWidth,
  fitsRackWidth,
  rackMountWidth,
  tooWideMessage,
  type MountWidth,
} from "@/lib/specs/mountWidth";
import { RACK_TOP_FORM_FACTOR } from "@/lib/specs/rackTypes";
import {
  addFaceAt,
  buildOccupancy,
  consumesUnits,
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
  /**
   * The "top of rack" location resting on this rack, if it has one.
   *
   * Things stood on the lid are beside the rack's contents rather than in
   * them, so they live in their own container and claim no units. It is edited
   * from here because that is where someone is standing when they want to put
   * a monitor on top.
   */
  topLocation?: LabRack | null;
  models: CatalogModel[];
}

export function RackEditor({ rack, topLocation, models }: RackEditorProps) {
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
    | { kind: "unit"; uStart: number }
    | { kind: "host"; deviceId: string }
    | { kind: "rack-top" }
    | null
  >(null);
  const addAtUnit = addTarget?.kind === "unit" ? addTarget.uStart : null;

  const flatten = React.useCallback((list: LabDevice[]) => {
    const flat: LabDevice[] = [];
    const walk = (items: LabDevice[]) => {
      for (const device of items) {
        flat.push(device);
        walk(device.children);
      }
    };
    walk(list);
    return flat;
  }, []);

  const devices = React.useMemo(
    () => flatten(rack.devices),
    [flatten, rack.devices],
  );

  // What is standing on the lid is edited from this page, but it belongs to
  // the lid's own container — so it is kept separate from the rack's contents
  // and only joined where the inspector needs to find whatever is selected.
  const topDevices = React.useMemo(
    () => (topLocation ? flatten(topLocation.devices) : []),
    [flatten, topLocation],
  );

  const selected =
    devices.find((device) => device.id === selectedId) ??
    topDevices.find((device) => device.id === selectedId) ??
    null;
  /** Which container the selected device is actually in. */
  const selectedContainer = topDevices.some((d) => d.id === selectedId)
    ? topLocation!
    : rack;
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
          { uHeight: 1, widthFraction: "full", mountWidth: "any" },
          face,
        );

  const freeAtTarget =
    addAtUnit == null
      ? null
      : freeRunAt(rack, occupancy, addAtUnit, {
          widthFraction: "full",
          mountWidth: "any",
          face: addFace ?? "both",
        });

  /** The widest gear this rack's rails can take, or null if it has none. */
  const rackWidth = React.useMemo(
    () => rackMountWidth(rack.formFactor),
    [rack.formFactor],
  );

  /**
   * Why a catalogue entry cannot be added here, or null when it can.
   *
   * Width is asked first and without a target unit, because it does not depend
   * on one: a 19" server is too wide for a 10" rack whether or not somebody has
   * clicked a unit yet, and saying so up front beats greying nothing out and
   * letting the server refuse the click.
   */
  const blocks = React.useCallback(
    (item: { uHeight: number; widthFraction: string; mountWidth: MountWidth }) => {
      if (!fitsRackWidth(item.mountWidth, rackWidth)) {
        return tooWideMessage(item.mountWidth, rack.formFactor);
      }
      if (addAtUnit == null || item.uHeight < 1) return null;
      const fits =
        addFaceAt(
          rack,
          occupancy,
          addAtUnit,
          {
            uHeight: item.uHeight,
            widthFraction: asWidthFraction(item.widthFraction),
            mountWidth: item.mountWidth,
          },
          face,
        ) !== null;
      return fits ? null : `${item.uHeight}U does not fit at U${addAtUnit}`;
    },
    [addAtUnit, rack, rackWidth, occupancy, face],
  );

  /**
   * Devices already on the rails that the rails are too narrow for.
   *
   * Nothing in the app can create one of these any more, but a lab documented
   * before widths existed can hold them, and a silent wrong drawing is worse
   * than an awkward truth. Named rather than moved: which end of the mistake
   * is wrong — the device or the rack it was put in — is the user's call.
   */
  const tooWide = React.useMemo(
    () =>
      devices.filter(
        (d) =>
          consumesUnits(d) &&
          d.uStart != null &&
          !fitsRackWidth(asMountWidth(d.mountWidth), rackWidth),
      ),
    [devices, rackWidth],
  );
  const firstTooWide = tooWide[0] ?? null;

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
          // The lid is a container of its own, so something put on top is
          // added to it rather than to the rack.
          rackId:
            addTarget?.kind === "rack-top" && topLocation
              ? topLocation.id
              : rack.id,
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
        // Neither a device mounted on something nor one stood on the lid was
        // ever looking for a unit.
        if (!data.placed && addHost == null && addTarget?.kind !== "rack-top") {
          setError(
            "Added, but there was no free run tall enough — set its position in the inspector.",
          );
        }
      },
    );
  }

  function handleSave(draft: DeviceDraft) {
    // Keeps whatever container the device is already in — saving a monitor
    // that is standing on the lid must not quietly move it into the rack.
    run(() => saveDevice({ ...draft, rackId: draft.rackId ?? rack.id }));
  }

  /**
   * Arms the palette for the rack's lid, making one first if it has none.
   *
   * The lid is a container like any other, but nobody wants to go and create
   * "Top of the main rack" by hand before they can put a monitor on it — so
   * the first thing put up there brings it into existence.
   */
  function armRackTop() {
    if (topLocation) {
      setAddTarget({ kind: "rack-top" });
      return;
    }
    run(
      () =>
        saveRack({
          name: `Top of ${rack.name}`,
          formFactor: RACK_TOP_FORM_FACTOR,
          sitsOnRackId: rack.id,
          uHeight: 0,
          uNumbering: rack.uNumbering,
          holeType: "square",
          mountingHardware: "none",
          purposeMarkdown: "",
          zoneId: rack.zoneId,
          isPublic: rack.isPublic,
        }),
      () => setAddTarget({ kind: "rack-top" }),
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

      {firstTooWide && (
        <Notice tone="warning">
          {tooWide.length === 1
            ? `${firstTooWide.name} is too wide for this rack — it needs ${
                MOUNT_WIDTH_LABELS[asMountWidth(firstTooWide.mountWidth)]
              }.`
            : `${firstTooWide.name} and ${tooWide.length - 1} other${
                tooWide.length > 2 ? "s are" : " is"
              } too wide for this rack.`}{" "}
          Correct the width in the inspector, or move{" "}
          {tooWide.length === 1 ? "it" : "them"} to a wider rack.
        </Notice>
      )}

      {addTarget?.kind === "rack-top" && topLocation && (
        <Notice tone="info">
          Choose something from the catalogue to stand on {topLocation.name}. It
          claims no rack units.
          <button
            type="button"
            onClick={() => setAddTarget(null)}
            className="ml-2 underline"
          >
            Cancel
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
            blocks={blocks}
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
          <RackTopStrip
            rackName={rack.name}
            top={topLocation ?? null}
            selectedId={selectedId}
            disabled={pending}
            onSelect={setSelectedId}
            onAdd={armRackTop}
          />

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
              rack={selectedContainer}
              hosts={hosts}
              allDevices={[...devices, ...topDevices]}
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

/**
 * What is standing on the rack's lid, drawn above the frame.
 *
 * Its own container, so nothing here claims a unit and none of it appears in
 * the capacity readout. It is edited from the rack page because that is where
 * someone is when they decide to put a monitor on top, but the devices belong
 * to the location, not to the rack.
 */
function RackTopStrip({
  rackName,
  top,
  selectedId,
  disabled,
  onSelect,
  onAdd,
}: {
  rackName: string;
  /** Null until something is put up there, which is what creates it. */
  top: LabRack | null;
  selectedId: string | null;
  disabled?: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="w-full max-w-md">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[10px] uppercase tracking-wide text-ink-muted">
          {top?.name ?? `Top of ${rackName}`}
        </span>
        <button
          type="button"
          onClick={onAdd}
          disabled={disabled}
          className="text-[11px] text-ink-muted hover:text-accent transition-colors inline-flex items-center gap-0.5 disabled:opacity-50"
        >
          <Icon name="plus" size={10} />
          Put something on top
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-1 rounded-t-md border border-b-0 border-dashed border-hairline bg-surface-1/40 p-1.5 min-h-10">
        {!top || top.devices.length === 0 ? (
          <span className="text-[11px] text-ink-muted px-1">
            Nothing on top of the rack.
          </span>
        ) : (
          top.devices.map((device) => (
            <button
              key={device.id}
              type="button"
              data-device-id={device.id}
              onClick={() => onSelect(device.id)}
              aria-pressed={selectedId === device.id}
              aria-label={`${device.name}, on ${top!.name}`}
              className={cn(
                "inline-flex items-center gap-1 rounded border px-1.5 py-1 transition-colors",
                selectedId === device.id
                  ? "border-accent bg-accent/5"
                  : "border-hairline bg-surface-2/60 hover:border-accent/50",
              )}
            >
              <Icon
                name={iconForDeviceType(device.typeSlug)}
                size={12}
                className="text-ink-muted"
              />
              <span className="text-[11px] text-ink truncate max-w-28">
                {device.name}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
