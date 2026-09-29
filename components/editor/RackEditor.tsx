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
import { portsHref } from "@/lib/lab/wiring";
import { belongsIn, canHostChildren } from "@/lib/specs/deviceTypes";
import {
  MOUNT_WIDTH_LABELS,
  asMountWidth,
  fitsRackWidth,
  rackMountWidth,
  tooWideMessage,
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
import type { DragSubject } from "@/lib/editor/dragSubject";
import { subjectFromCatalog, subjectFromDevice } from "@/lib/editor/dragSubject";
import type { DropTarget } from "@/lib/editor/useRackDrag";
import { useRackDrag } from "@/lib/editor/useRackDrag";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";
import { TabBar } from "@/components/ui/Tabs";
import { useAction } from "@/lib/admin/useAction";
import { DevicePalette } from "./DevicePalette";
import { DeviceInspector, type DeviceDraft } from "./DeviceInspector";
import { DragChip } from "./DragChip";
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

/**
 * What the palette will fill next: a rack unit, a device that carries other
 * devices, or the rack's lid. Adding a HAT has nothing to do with a unit
 * number, so the target has to be able to be any of the three.
 *
 * It is both what a click arms and what a drop resolves to, so the two ways of
 * adding something end up in the same place.
 */
type AddTarget =
  | { kind: "unit"; uStart: number }
  | { kind: "host"; deviceId: string }
  | { kind: "rack-top" }
  | null;

/** A resolved drop, said in the vocabulary the add path already speaks. */
function toAddTarget(target: DropTarget): AddTarget {
  switch (target.kind) {
    case "unit":
      return { kind: "unit", uStart: target.uStart };
    case "host":
      return { kind: "host", deviceId: target.deviceId };
    case "lid":
      return { kind: "rack-top" };
  }
}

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
  /**
   * The rack's settings form, shown on its own tab.
   *
   * Handed in already rendered rather than built here: the form belongs to the
   * route that knows about zones, and this component has no business importing
   * out of `app/`.
   */
  settings: React.ReactNode;
  /** Select this device on arrival — `?device=` from the racks index. */
  initialDeviceId?: string | null;
}

export function RackEditor({
  rack,
  topLocation,
  models,
  settings,
  initialDeviceId = null,
}: RackEditorProps) {
  const router = useRouter();

  // Kept beside `face` rather than folded into it, so everything that asks
  // which way the rack is turned still gets an answer while the settings are
  // open — and so leaving them comes back to the face you left.
  const [onSettings, setOnSettings] = React.useState(false);
  const [uPx, setUPx] = React.useState(30);
  const { pending, error, fieldError, fieldErrorPaths, setError, run, clear } =
    useAction();
  const [addTarget, setAddTarget] = React.useState<AddTarget>(null);
  const addAtUnit = addTarget?.kind === "unit" ? addTarget.uStart : null;

  // Measured by the drag to turn a pointer position into a unit, a host or the
  // lid. Held here because a gesture can start in the palette and end on either
  // of the other two, and nothing lower down can see all three.
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  const lidRef = React.useRef<HTMLDivElement | null>(null);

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

  // A linked device can be in the rack or on its lid, so both lists are
  // searched. Declared here rather than with the other state because it needs
  // them.
  const linked = React.useCallback(
    (id: string | null) =>
      (id && [...devices, ...topDevices].find((d) => d.id === id)) || null,
    [devices, topDevices],
  );

  const [selectedId, setSelectedId] = React.useState<string | null>(
    () => linked(initialDeviceId)?.id ?? null,
  );

  // An error belongs to the device whose save raised it, so moving to another
  // one starts clean rather than flagging tabs it has nothing wrong on.
  function select(id: string | null) {
    if (id !== selectedId) clear();
    setSelectedId(id);
  }

  // Selecting something mounted on the rear and then showing the front would
  // put the inspector on a device the rack is not displaying. A device on both
  // faces is visible either way, so the front is as good an answer as any.
  const [face, setFace] = React.useState<"front" | "rear">(() =>
    linked(initialDeviceId)?.face === "rear" ? "rear" : "front",
  );

  /**
   * Follow `?device=` when it changes under us.
   *
   * The initialisers only run on mount, and arriving from the sidebar while
   * already here is a client navigation, so this component is never remounted.
   * Comparing against the previous value during render reacts to the prop
   * actually changing, so `router.refresh()` after a save — same string, no
   * change — cannot clobber an in-page selection.
   */
  const [urlDeviceId, setUrlDeviceId] = React.useState(initialDeviceId);
  if (urlDeviceId !== initialDeviceId) {
    setUrlDeviceId(initialDeviceId);
    const target = linked(initialDeviceId);
    if (target) {
      setSelectedId(target.id);
      setFace(target.face === "rear" ? "rear" : "front");
      setOnSettings(false);
    }
  }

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
    (model: CatalogModel | null, typeSlug: string) => {
      // Measured through the same helper the drop preview and the server use,
      // so a 0U catalogue entry is greyed against its type's real height
      // rather than against nothing.
      const item = subjectFromCatalog(model, typeSlug, rack);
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
            widthFraction: item.widthFraction,
            mountWidth: item.mountWidth,
          },
          face,
        ) !== null;
      return fits ? null : `${item.uHeight}U does not fit at U${addAtUnit}`;
    },
    [addAtUnit, rack, rackWidth, occupancy, face],
  );

  // A rack only ever holds hardware, so the cloud catalogue stays out of it.
  const fits = React.useCallback(
    (typeSlug: string) => belongsIn(typeSlug, rack.formFactor),
    [rack.formFactor],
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


  /**
   * Adds a catalogue entry to a target.
   *
   * `to` is what a drop resolved to; without it the armed target is used, which
   * is the click path. Taking it as an argument rather than reading state is
   * what lets a drop go somewhere other than whatever happens to be armed.
   */
  function handleAdd(
    model: CatalogModel | null,
    typeSlug: string,
    to?: AddTarget,
  ) {
    const target = to ?? addTarget;
    const unit = target?.kind === "unit" ? target.uStart : null;
    const host =
      target?.kind === "host"
        ? (devices.find((d) => d.id === target.deviceId) ?? null)
        : null;
    const onLid = target?.kind === "rack-top";

    run(
      async () => {
        // The lid is a container of its own, so something put on top is added
        // to it rather than to the rack — and the first thing put up there is
        // what brings it into existence.
        let containerId = rack.id;
        if (onLid) {
          if (topLocation) {
            containerId = topLocation.id;
          } else {
            const made = await saveRack(lidDraft());
            if (!made.ok) return made;
            containerId = made.data.id;
          }
        }

        return addDeviceFromCatalog({
          rackId: containerId,
          catalogModelId: model?.slug ?? null,
          typeSlug,
          uStart: unit,
          parentDeviceId: host?.id ?? null,
          // The server resolves the actual face; this only says which side of
          // the rack is on screen, so a device added from the front of a unit
          // whose rear is taken lands on the front.
          preferredFace: face,
        });
      },
      (data) => {
        setSelectedId(data.id);
        setAddTarget(null);
        // Neither a device mounted on something nor one stood on the lid was
        // ever looking for a unit.
        if (!data.placed && host == null && !onLid) {
          setError(
            "Added, but there was no free run tall enough — set its position in the inspector.",
          );
        }
      },
    );
  }

  /**
   * Where a drag let go.
   *
   * The gesture does not know the difference between adding and moving — it
   * carries a subject and reports a target — so the choice of server action is
   * made here, from whether the subject came with a device row behind it.
   */
  function handleDrop(subject: DragSubject, target: DropTarget) {
    const device = subject.device;

    if (!device) {
      handleAdd(subject.model, subject.typeSlug, toAddTarget(target));
      return;
    }

    if (target.kind === "host") {
      run(
        () =>
          setDeviceParent({ id: device.id, parentDeviceId: target.deviceId }),
        () => setSelectedId(device.id),
      );
      return;
    }

    if (target.kind === "unit") {
      run(
        () =>
          moveDevice({ id: device.id, rackId: rack.id, uStart: target.uStart }),
        () => setSelectedId(device.id),
      );
    }
    // The lid is never offered as a target for a device already in the rack:
    // that is a move between containers, which this gesture cannot express.
  }

  const { drag, beginDrag, keyHandler, announcement } = useRackDrag({
    rack,
    devices,
    uPx,
    face,
    bodyRef,
    lidRef,
    onDrop: handleDrop,
    disabled: pending,
  });

  /** The lid this rack would have, described the one way both callers need it. */
  function lidDraft() {
    return {
      name: `Top of ${rack.name}`,
      formFactor: RACK_TOP_FORM_FACTOR,
      sitsOnRackId: rack.id,
      uHeight: 0,
      uNumbering: rack.uNumbering,
      holeType: "square" as const,
      mountingHardware: "none" as const,
      purposeMarkdown: "",
      zoneId: rack.zoneId,
      isPublic: rack.isPublic,
    };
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
    run(() => saveRack(lidDraft()), () => setAddTarget({ kind: "rack-top" }));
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
      <TabBar
        tabs={[
          ["front", "Front"],
          ["rear", "Rear"],
          ["settings", "Settings"],
        ]}
        value={onSettings ? "settings" : face}
        onChange={(value) => {
          if (value === "settings") {
            setOnSettings(true);
            return;
          }
          setOnSettings(false);
          setFace(value);
        }}
        label="Rack view"
      />

      {/* Both panels stay mounted and hide with `display: none`, which also
          takes the hidden one out of the tab order and the accessibility tree.
          Unmounting would drop a half-typed settings draft on the floor, and
          take the selection and zoom with it on the way back. */}
      <div
        className={cn("flex flex-col gap-3 min-h-0", onSettings && "hidden")}
      >
        <div className="flex flex-wrap items-center gap-2">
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

        {/* Shown here only when the inspector is not open to show it instead:
            a save that failed should say so beside the form you were filling
            in, not at the top of a page you may have scrolled away from. */}
        {error && !selected && (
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
              onDragStart={(model, typeSlug, event) =>
                beginDrag(subjectFromCatalog(model, typeSlug, rack), event)
              }
              disabled={pending}
              // Nothing mounted on a host needs a free run, so the U-height
              // greying is off for a host target.
              blocks={blocks}
              fits={fits}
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
              onSelect={select}
              onAdd={armRackTop}
              dropRef={lidRef}
              armed={drag?.target?.kind === "lid"}
            />

            <EditableRack
              rack={rack}
              face={face}
              uPx={uPx}
              selectedId={selectedId}
              onSelect={select}
              onAddAt={(uStart) => setAddTarget({ kind: "unit", uStart })}
              onAddTo={(deviceId) => setAddTarget({ kind: "host", deviceId })}
              drag={drag}
              beginDrag={beginDrag}
              keyHandler={keyHandler}
              bodyRef={bodyRef}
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
                        onClick={() => select(device.id)}
                        // Draggable for the same reason the palette is: typing a
                        // number into the inspector is a poor way to say "here".
                        onPointerDown={(event) =>
                          beginDrag(subjectFromDevice(device), event)
                        }
                        aria-pressed={selectedId === device.id}
                        className={cn(
                          "flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors",
                          "border-dashed border-hairline bg-surface-1 hover:border-accent/50",
                          "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
                          "cursor-grab active:cursor-grabbing",
                          selectedId === device.id && "border-accent ring-1 ring-accent/30",
                          drag?.subject.id === device.id && "opacity-40",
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
                error={error}
                fieldError={fieldError}
                errorPaths={fieldErrorPaths}
                onSave={handleSave}
                onDelete={handleDelete}
                onClose={() => select(null)}
                onSelectDevice={select}
                onAddTo={(deviceId) => setAddTarget({ kind: "host", deviceId })}
                onDetach={handleDetach}
                onEditPorts={() => router.push(portsHref(selected))}
                onEditSoftware={() =>
                  router.push(`/admin/software?device=${selected.id}`)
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

      <div className={cn(!onSettings && "hidden")}>{settings}</div>

      {drag && (
        <DragChip
          pointer={drag.pointer}
          subject={drag.subject}
          hasTarget={drag.target != null}
          valid={drag.valid}
        />
      )}

      {/* A move that happened without a pointer is otherwise invisible, and a
          refused drop leaves nothing on screen to read. */}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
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
  dropRef,
  armed,
}: {
  rackName: string;
  /** Null until something is put up there, which is what creates it. */
  top: LabRack | null;
  selectedId: string | null;
  disabled?: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  /** Measured by the drag, so the strip can be dropped onto. */
  dropRef: React.RefObject<HTMLDivElement | null>;
  /** True while a drag is hovering it. */
  armed?: boolean;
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

      <div
        ref={dropRef}
        className={cn(
          "flex flex-wrap items-end gap-1 rounded-t-md border border-b-0 border-dashed p-1.5 min-h-10",
          "transition-colors",
          armed
            ? "border-accent bg-accent/10"
            : "border-hairline bg-surface-1/40",
        )}
      >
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
