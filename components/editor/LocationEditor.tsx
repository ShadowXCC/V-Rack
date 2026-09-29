"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  addDeviceFromCatalog,
  deleteDevice,
  reorderDevices,
  saveDevice,
  setDeviceParent,
} from "@/lib/actions/lab";
import type { CatalogModel } from "@/lib/catalog/schema";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { portsHref } from "@/lib/lab/wiring";
import { belongsIn, canHostChildren, deviceType } from "@/lib/specs/deviceTypes";
import { rackFormFactor } from "@/lib/specs/rackTypes";
import type { DragSubject } from "@/lib/editor/dragSubject";
import { subjectFromCatalog, subjectFromDevice } from "@/lib/editor/dragSubject";
import { reorderIds } from "@/lib/editor/slotIndex";
import type { SurfaceDropTarget } from "@/lib/editor/useSurfaceDrag";
import { useSurfaceDrag } from "@/lib/editor/useSurfaceDrag";
import { DEFAULT_U_PX } from "@/components/floor/geometry";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";
import { TabBar } from "@/components/ui/Tabs";
import { useAction } from "@/lib/admin/useAction";
import { DevicePalette } from "./DevicePalette";
import { DeviceInspector, type DeviceDraft } from "./DeviceInspector";
import { DragChip } from "./DragChip";
import { EditableSurface } from "./EditableSurface";

/**
 * The editor for somewhere that is not a rack.
 *
 * A desk, a wall, the top of a rack, the cloud — and the bucket of devices
 * that belong to no container at all. None of them have rails, so there is no
 * unit to argue about and nothing can be refused for not fitting. What is left
 * is what is here, what is carrying what, and the order it stands in.
 *
 * That order used to be whatever the database happened to return, because
 * nothing ever wrote `sort_order`. It is now the thing this editor is for:
 * somewhere with a surface draws one and you rearrange the tiles on it, and
 * everywhere else keeps the indented list and lets you drag the rows.
 *
 * It is deliberately the same palette and the same inspector as the rack
 * editor. A Pi on a desk is the same Pi, takes the same HATs, and should not
 * be documented through a different form.
 */

/**
 * What the palette will fill next.
 *
 * Both what a click arms — a host, chosen with the `+` on a row — and what a
 * drop resolves to, so the two ways of adding something end in one place. The
 * same shape `RackEditor` uses, minus the targets a surface has no notion of.
 */
type AddTarget = SurfaceDropTarget | null;

export interface LocationEditorProps {
  /** Null for the "not in anything" bucket, which has no row of its own. */
  location: LabRack | null;
  devices: LabDevice[];
  models: CatalogModel[];
  /**
   * This location's settings form, shown on its own tab.
   *
   * Optional because the "not in anything" bucket is not a row and has nothing
   * to configure — without it there is no second tab, so no tab bar either.
   */
  settings?: React.ReactNode;
  /** A line about what this place is, sitting above its contents. */
  note?: React.ReactNode;
  /** Select this device on arrival — `?device=` from the racks index. */
  initialDeviceId?: string | null;
}

export function LocationEditor({
  location,
  devices: roots,
  models,
  settings,
  note,
  initialDeviceId = null,
}: LocationEditorProps) {
  const router = useRouter();

  const devices = React.useMemo(() => {
    const flat: LabDevice[] = [];
    const walk = (list: LabDevice[]) => {
      for (const device of list) {
        flat.push(device);
        walk(device.children);
      }
    };
    walk(roots);
    return flat;
  }, [roots]);

  // Nothing is selected by default — the panel opens empty. A `?device=` link
  // is the exception, and an id that is not here is ignored rather than
  // leaving the panel pointed at nothing.
  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialDeviceId && devices.some((d) => d.id === initialDeviceId)
      ? initialDeviceId
      : null,
  );

  /**
   * Follow `?device=` when it changes under us.
   *
   * The initialiser only runs on mount, and arriving from the sidebar while
   * already here is a client navigation, so this component is never remounted.
   * Comparing against the previous value during render reacts to the prop
   * actually changing, so `router.refresh()` after a save — same string, no
   * change — cannot clobber an in-page selection.
   */
  const [urlDeviceId, setUrlDeviceId] = React.useState(initialDeviceId);
  if (urlDeviceId !== initialDeviceId) {
    setUrlDeviceId(initialDeviceId);
    if (initialDeviceId && devices.some((d) => d.id === initialDeviceId)) {
      setSelectedId(initialDeviceId);
    }
  }

  const [onSettings, setOnSettings] = React.useState(false);
  const { pending, error, fieldError, fieldErrorPaths, setError, run, clear } =
    useAction();
  const [addHostId, setAddHostId] = React.useState<string | null>(null);

  // An error belongs to the device whose save raised it, so moving to another
  // one starts clean rather than flagging tabs it has nothing wrong on.
  function select(id: string | null) {
    if (id !== selectedId) clear();
    setSelectedId(id);
  }

  const selected = devices.find((device) => device.id === selectedId) ?? null;
  const hosts = devices.filter((d) => canHostChildren(d.typeSlug));
  const addHost = addHostId
    ? (devices.find((d) => d.id === addHostId) ?? null)
    : null;

  /*
   * Guarded on `location` rather than reading a slug off it, because
   * `rackFormFactor` falls back to `custom` — which is a rack — for anything
   * it does not recognise. The loose bucket is not a surface: it is a list of
   * things that are nowhere, and drawing it as a desk would say otherwise.
   */
  const layout = location ? rackFormFactor(location.formFactor).layout : "list";
  const onSurface = layout === "surface";

  // One ref for both shapes the contents take: the surface's wrapping row of
  // tiles, and for a list, the whole panel. The drag only ever asks it for a
  // box and for the elements marked as tiles inside it. A list hands over the
  // panel rather than its `<ul>` so an empty list, or the space below the last
  // row, still takes a drop.
  const surfaceRef = React.useRef<HTMLElement>(null);

  function handleAdd(
    model: CatalogModel | null,
    typeSlug: string,
    target: AddTarget = addHost ? { kind: "host", deviceId: addHost.id } : null,
  ) {
    const host = target?.kind === "host" ? target.deviceId : null;

    run(
      async () => {
        const added = await addDeviceFromCatalog({
          rackId: location?.id ?? null,
          catalogModelId: model?.slug ?? null,
          typeSlug,
          parentDeviceId: host,
        });
        if (!added.ok) return added;

        // The server appends, so anything dropped at the end is already in the
        // right place and the second round trip is skipped. Only a drop
        // between two things costs a rearrange.
        if (target?.kind === "slot" && target.index < roots.length) {
          const ids = [...roots.map((device) => device.id), added.data.id];
          const moved = await reorderDevices({
            ids: reorderIds(ids, added.data.id, target.index),
          });
          if (!moved.ok) return moved;
        }

        return added;
      },
      (data) => {
        setSelectedId(data.id);
        setAddHostId(null);
      },
    );
  }

  function handleReorder(deviceId: string, gap: number) {
    run(() =>
      reorderDevices({
        ids: reorderIds(
          roots.map((device) => device.id),
          deviceId,
          gap,
        ),
      }),
    );
  }

  function handleDrop(subject: DragSubject, target: SurfaceDropTarget) {
    const device = subject.device;

    if (!device) {
      handleAdd(subject.model, subject.typeSlug, target);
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

    handleReorder(device.id, target.index);
  }

  const { drag, beginDrag, keyHandler, announcement } = useSurfaceDrag({
    roots,
    devices,
    surfaceRef,
    onDrop: handleDrop,
    disabled: pending,
  });

  /*
   * A bare type tile has no model, so it becomes whatever its container takes.
   * Nothing on a surface bolts to anything, so the fallback for the loose
   * bucket only has to be something with no rails — which is what
   * `freestanding` is.
   */
  const dragFrom = location ?? { formFactor: "freestanding" };

  // The cloud offers cloud services and nothing else; everywhere else, the
  // loose bucket included, offers only hardware.
  const formFactor = location?.formFactor ?? null;
  const fits = React.useCallback(
    (typeSlug: string) => belongsIn(typeSlug, formFactor),
    [formFactor],
  );

  return (
    <div className="flex flex-col gap-3 min-h-0">
      {settings != null && (
        <TabBar
          tabs={[
            ["contents", "Contents"],
            ["settings", "Settings"],
          ]}
          value={onSettings ? "settings" : "contents"}
          onChange={(value) => setOnSettings(value === "settings")}
          label="Location view"
        />
      )}

      {/* Hidden rather than unmounted, so a half-typed settings draft survives
          a look at what is in here. */}
      <div
        className={cn("flex flex-col gap-3 min-h-0", onSettings && "hidden")}
      >
        {note != null && <p className="text-sm text-ink-muted">{note}</p>}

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

        {addHost && (
          <Notice tone="info">
            Choose something from the catalogue to mount on {addHost.name}.
            <button
              type="button"
              onClick={() => setAddHostId(null)}
              className="ml-2 underline"
            >
              Cancel
            </button>
          </Notice>
        )}

        <div className="grid lg:grid-cols-[16rem_1fr_22rem] gap-4 min-h-0">
          <aside className="rounded-lg border border-hairline bg-surface-1 p-3 min-h-0 max-h-[36rem] flex flex-col order-2 lg:order-1">
            {/* No `blocks`: a location has no rails, so nothing in the catalogue
                can be the wrong size for it. */}
            <DevicePalette
              models={models}
              onPick={handleAdd}
              onDragStart={(model, typeSlug, event) =>
                beginDrag(subjectFromCatalog(model, typeSlug, dragFrom), event)
              }
              disabled={pending}
              fits={fits}
              targetLabel={addHost?.name ?? location?.name ?? "Not in anything"}
              // The only confirmation a keyboard user gets that arming a host
              // worked: focus moves into the catalogue search. The rack editor
              // has always passed this; this one did not, so arming from the
              // `+` on a row gave no feedback at all.
              focusToken={addHostId}
            />
          </aside>

          <div
            ref={
              onSurface
                ? undefined
                : (element) => {
                    surfaceRef.current = element;
                  }
            }
            className={cn(
              "rounded-lg border p-4 overflow-auto order-1 lg:order-2 min-h-0 max-h-[36rem] transition-colors",
              // An empty list has no rows to draw the insertion bar against, so
              // the panel itself says it will take the drop.
              !onSurface && roots.length === 0 && drag?.target
                ? "border-accent bg-accent/5"
                : "border-hairline bg-surface-0",
            )}
          >
            {onSurface ? (
              <EditableSurface
                rack={location}
                roots={roots}
                uPx={DEFAULT_U_PX}
                selectedId={selectedId}
                onSelect={select}
                onAddTo={setAddHostId}
                drag={drag}
                beginDrag={beginDrag}
                keyHandler={keyHandler}
                surfaceRef={surfaceRef}
                pending={pending}
              />
            ) : roots.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-center p-6">
                <Icon name="server" size={24} className="text-ink-muted" />
                <p className="text-xs text-ink-muted leading-relaxed max-w-xs">
                  Nothing here yet. Drag or click something in the catalogue to
                  add it.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-1">
                {roots.map((device, index) => (
                  <ContentRow
                    key={device.id}
                    device={device}
                    depth={0}
                    position={index + 1}
                    total={roots.length}
                    selectedId={selectedId}
                    dragging={drag?.subject.id === device.id}
                    hostTarget={
                      drag?.target?.kind === "host" &&
                      drag.target.deviceId === device.id
                    }
                    dragValid={drag?.valid ?? false}
                    onSelect={select}
                    onAddTo={setAddHostId}
                    onPointerDown={(event) =>
                      beginDrag(subjectFromDevice(device), event)
                    }
                    onKeyDown={keyHandler(device)}
                  />
                ))}
              </ul>
            )}

            {/* The list has no surface to draw the insertion bar over, so it
                gets its own. The hook lays the bar down for a single column,
                so this is the same element the surface draws. */}
            {!onSurface && drag?.caret && (
              <div
                aria-hidden="true"
                className="fixed rounded-full bg-accent pointer-events-none z-40"
                style={drag.caret}
              />
            )}
          </div>

          <aside className="rounded-lg border border-hairline bg-surface-1 min-h-0 max-h-[36rem] order-3">
            {selected ? (
              <DeviceInspector
                key={selected.id}
                device={selected}
                rack={location}
                hosts={hosts}
                allDevices={devices}
                saving={pending}
                error={error}
                fieldError={fieldError}
                errorPaths={fieldErrorPaths}
                onSave={(draft: DeviceDraft) =>
                  run(() => saveDevice({ ...draft, rackId: location?.id ?? null }))
                }
                onDelete={() =>
                  run(
                    () => deleteDevice({ id: selected.id }),
                    () => setSelectedId(null),
                  )
                }
                onClose={() => select(null)}
                onSelectDevice={select}
                onAddTo={setAddHostId}
                onDetach={(deviceId) =>
                  run(() => setDeviceParent({ id: deviceId, parentDeviceId: null }))
                }
                onEditPorts={() => router.push(portsHref(selected))}
                onEditSoftware={() =>
                  router.push(`/admin/software?device=${selected.id}`)
                }
              />
            ) : (
              <div className="p-6 text-center flex flex-col items-center justify-center h-full gap-2">
                <Icon name="server" size={24} className="text-ink-muted" />
                <p className="text-xs text-ink-muted leading-relaxed">
                  Select something to edit it.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>

      {settings != null && (
        <div className={cn(!onSettings && "hidden")}>{settings}</div>
      )}

      {drag && (
        <DragChip
          pointer={drag.pointer}
          subject={drag.subject}
          hasTarget={drag.target != null}
          valid={drag.valid}
          // Nothing standing on a desk claims a unit, so a height badge here
          // would be a measurement of something that is not being measured.
          showHeight={false}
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
 * One device and whatever it is carrying, indented.
 *
 * A flat list would lose the only structure a location has — a Pi on a desk
 * with three HATs on it reads as four unrelated things otherwise.
 *
 * The rows are siblings in the DOM even where they are nested in meaning, so
 * only the roots carry `data-tile-id` and only the roots can be picked up. The
 * drag looks for that attribute rather than for the container's children,
 * which is what keeps a HAT from being offered as somewhere to drop and saves
 * restructuring a list several tests already know the shape of.
 *
 * Reordering what a device carries is deliberately not offered: nothing draws
 * that order, so there would be nothing to see for it.
 */
function ContentRow({
  device,
  depth,
  position,
  total,
  selectedId,
  dragging,
  hostTarget,
  dragValid,
  onSelect,
  onAddTo,
  onPointerDown,
  onKeyDown,
}: {
  device: LabDevice;
  depth: number;
  position?: number;
  total?: number;
  selectedId: string | null;
  dragging?: boolean;
  hostTarget?: boolean;
  dragValid?: boolean;
  onSelect: (id: string) => void;
  onAddTo: (id: string) => void;
  onPointerDown?: (event: React.PointerEvent) => void;
  onKeyDown?: (event: React.KeyboardEvent) => void;
}) {
  const type = deviceType(device.typeSlug);
  const root = depth === 0;
  const hosts = canHostChildren(device.typeSlug);

  return (
    <>
      <li
        style={{ marginLeft: depth * 16 }}
        data-tile-id={root ? device.id : undefined}
      >
        <div
          className={cn(
            "flex items-center gap-2 rounded border px-2 py-1.5 transition-colors",
            selectedId === device.id
              ? "border-accent bg-accent/5"
              : "border-hairline bg-surface-2/40 hover:border-accent/50",
            hostTarget &&
              (dragValid ? "ring-2 ring-accent" : "ring-2 ring-danger/60"),
            dragging && "opacity-40",
          )}
        >
          <button
            type="button"
            data-device-id={device.id}
            onClick={() => onSelect(device.id)}
            onPointerDown={onPointerDown}
            onKeyDown={(event) => {
              if (event.key === "a" && !event.metaKey && !event.ctrlKey && hosts) {
                event.preventDefault();
                onSelect(device.id);
                onAddTo(device.id);
                return;
              }
              onKeyDown?.(event);
            }}
            aria-label={
              root && total
                ? `${device.name}, ${type.label}, position ${position} of ${total}. ` +
                  `Arrow keys move it, Enter places it.` +
                  (hosts ? ` A mounts something on it.` : "")
                : undefined
            }
            className={cn(
              "flex items-center gap-2 min-w-0 flex-1 text-left touch-none",
              root && "cursor-grab active:cursor-grabbing",
            )}
          >
            {root && (
              <Icon
                name="drag"
                size={12}
                className="text-ink-muted/60 shrink-0"
                aria-hidden="true"
              />
            )}
            <Icon
              name={iconForDeviceType(device.typeSlug)}
              size={14}
              className="text-ink-muted shrink-0"
            />
            <span className="text-xs text-ink truncate">{device.name}</span>
            <span className="text-[10px] text-ink-muted shrink-0">
              {type.label}
            </span>
          </button>

          {hosts && (
            <button
              type="button"
              onClick={() => onAddTo(device.id)}
              title={`Mount something on ${device.name}`}
              aria-label={`Mount something on ${device.name}`}
              className="shrink-0 rounded p-1 text-ink-muted hover:text-accent hover:bg-surface-2"
            >
              <Icon name="plus" size={12} />
            </button>
          )}
        </div>
      </li>
      {device.children.map((child) => (
        <ContentRow
          key={child.id}
          device={child}
          depth={depth + 1}
          selectedId={selectedId}
          onSelect={onSelect}
          onAddTo={onAddTo}
        />
      ))}
    </>
  );
}
