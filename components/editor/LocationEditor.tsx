"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  addDeviceFromCatalog,
  deleteDevice,
  saveDevice,
  setDeviceParent,
} from "@/lib/actions/lab";
import type { CatalogModel } from "@/lib/catalog/schema";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { canHostChildren, deviceType } from "@/lib/specs/deviceTypes";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";
import { TabBar } from "@/components/ui/Tabs";
import { DevicePalette } from "./DevicePalette";
import { DeviceInspector, type DeviceDraft } from "./DeviceInspector";

/**
 * The editor for somewhere that is not a rack.
 *
 * A desk, a wall, the top of a rack, the cloud — and the bucket of devices
 * that belong to no container at all. None of them have rails, so there is no
 * position to drag something to and no unit to argue about: the contents are
 * a list, and the only questions are what is here and what is carrying what.
 *
 * It is deliberately the same palette and the same inspector as the rack
 * editor. A Pi on a desk is the same Pi, takes the same HATs, and should not
 * be documented through a different form.
 */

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
}

export function LocationEditor({
  location,
  devices: roots,
  models,
  settings,
  note,
}: LocationEditorProps) {
  const router = useRouter();

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [onSettings, setOnSettings] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [addHostId, setAddHostId] = React.useState<string | null>(null);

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

  const selected = devices.find((device) => device.id === selectedId) ?? null;
  const hosts = devices.filter((d) => canHostChildren(d.typeSlug));
  const addHost = addHostId
    ? (devices.find((d) => d.id === addHostId) ?? null)
    : null;

  function run<T>(
    action: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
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

  function handleAdd(model: CatalogModel | null, typeSlug: string) {
    run(
      () =>
        addDeviceFromCatalog({
          rackId: location?.id ?? null,
          catalogModelId: model?.slug ?? null,
          typeSlug,
          parentDeviceId: addHost?.id ?? null,
        }),
      (data) => {
        setSelectedId(data.id);
        setAddHostId(null);
      },
    );
  }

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
              disabled={pending}
              targetLabel={addHost?.name ?? location?.name ?? "Not in anything"}
            />
          </aside>

          <div className="rounded-lg border border-hairline bg-surface-0 p-4 overflow-auto order-1 lg:order-2 min-h-0 max-h-[36rem]">
            {roots.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-center p-6">
                <Icon name="server" size={24} className="text-ink-muted" />
                <p className="text-xs text-ink-muted leading-relaxed max-w-xs">
                  Nothing here yet. Pick something from the catalogue to put
                  {location ? ` in ${location.name}` : " here"}.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-1">
                {roots.map((device) => (
                  <ContentRow
                    key={device.id}
                    device={device}
                    depth={0}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onAddTo={setAddHostId}
                  />
                ))}
              </ul>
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
                error={null}
                onSave={(draft: DeviceDraft) =>
                  run(() => saveDevice({ ...draft, rackId: location?.id ?? null }))
                }
                onDelete={() =>
                  run(
                    () => deleteDevice({ id: selected.id }),
                    () => setSelectedId(null),
                  )
                }
                onClose={() => setSelectedId(null)}
                onSelectDevice={setSelectedId}
                onAddTo={setAddHostId}
                onDetach={(deviceId) =>
                  run(() => setDeviceParent({ id: deviceId, parentDeviceId: null }))
                }
                onEditPorts={() =>
                  router.push(`/admin/network?device=${selected.id}`)
                }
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
    </div>
  );
}

/**
 * One device and whatever it is carrying, indented.
 *
 * A flat list would lose the only structure a location has — a Pi on a desk
 * with three HATs on it reads as four unrelated things otherwise.
 */
function ContentRow({
  device,
  depth,
  selectedId,
  onSelect,
  onAddTo,
}: {
  device: LabDevice;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddTo: (id: string) => void;
}) {
  const type = deviceType(device.typeSlug);

  return (
    <>
      <li style={{ marginLeft: depth * 16 }}>
        <div
          className={cn(
            "flex items-center gap-2 rounded border px-2 py-1.5 transition-colors",
            selectedId === device.id
              ? "border-accent bg-accent/5"
              : "border-hairline bg-surface-2/40 hover:border-accent/50",
          )}
        >
          <button
            type="button"
            data-device-id={device.id}
            onClick={() => onSelect(device.id)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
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

          {canHostChildren(device.typeSlug) && (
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
