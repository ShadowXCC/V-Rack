"use client";

import * as React from "react";
import { deviceType } from "@/lib/specs/deviceTypes";
import { rackFormFactor } from "@/lib/specs/rackTypes";
import { railLabel, usedUnits } from "@/lib/editor/occupancy";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { AttachedBadge, DeviceSlot } from "./DeviceSlot";
import { Faceplate, faceplateCounts } from "./Faceplate";
import { SurfaceBar } from "./SurfaceChrome";
import {
  isCompact,
  rackGeometry,
  surfaceTileSize,
  surfaceWidthPx,
} from "./geometry";

export interface RackViewProps {
  rack: LabRack;
  /**
   * The "top of rack" location resting on this rack, if it has one.
   *
   * Its contents are stood on the rack rather than mounted in it, so they are
   * drawn on the lid and claim no units. It is a container in its own right —
   * it just has nowhere to be except here.
   */
  topLocation?: LabRack | null;
  face: "front" | "rear";
  uPx: number;
  selectedId: string | null;
  highlightedIds?: Set<string>;
  dimOthers?: boolean;
  onSelectDevice: (deviceId: string) => void;
  onSelectRack: (rackId: string) => void;
}

/**
 * Dispatches to the right chassis renderer. Racks with rack units, flat
 * surfaces and cloud services are genuinely different shapes, but they share
 * the header, the selection behaviour and the keyboard model.
 */
export function RackView(props: RackViewProps) {
  const layout = rackFormFactor(props.rack.formFactor).layout;

  return (
    // Marks one whole container on the floor, as opposed to `data-rack-header`
    // which is the strip the scroll-into-view aims at. What is drawn here, and
    // in what order, is now something the hoster chooses, so the floor has to
    // be able to say which block is which.
    <div
      data-rack-id={props.rack.id}
      className="flex flex-col items-center gap-2 shrink-0"
    >
      <RackHeader {...props} />
      {layout === "u" && props.topLocation && (
        <RackTopBand {...props} top={props.topLocation} />
      )}
      {layout === "u" && <UnitRack {...props} />}
      {layout === "surface" && <SurfaceRack {...props} />}
      {layout === "list" && <CloudRack {...props} />}
      <RackFooter rack={props.rack} />
    </div>
  );
}

/**
 * What is standing on top of a rack.
 *
 * Drawn as a shallow band resting on the frame, aligned to the rack body so it
 * reads as sitting on it rather than floating above. Nothing here claims a
 * unit, which is the whole reason it is a location and not a mount style —
 * the rack's capacity is untouched by whatever ends up on the lid.
 */
function RackTopBand({
  rack,
  top,
  face,
  uPx,
  selectedId,
  dimOthers,
  highlightedIds,
  onSelectDevice,
  onSelectRack,
}: RackViewProps & { top: LabRack }) {
  if (top.devices.length === 0) return null;

  const geo = rackGeometry(rack, uPx);
  const showNumbers = uPx >= 16;
  const gutterPx = showNumbers ? Math.max(14, uPx * 0.7) : 0;

  return (
    <div className="flex items-stretch" style={{ paddingLeft: gutterPx }}>
      {/*
        The band itself is the control.
        
        It used to have an `sr-only` button beside it, so the comment below was
        true for a screen reader and false for everyone else: clicking the
        visible band did nothing. A button wrapping the tiles would swallow
        their own clicks, so this is a plain region with a keyboard handler and
        the tiles layered above it.
      */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`${top.name}, ${top.devices.length} on it`}
        onClick={(event) => {
          // A tile's own button handles its own click.
          if ((event.target as HTMLElement).closest("button")) return;
          onSelectRack(top.id);
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelectRack(top.id);
          }
        }}
        className={cn(
          "flex items-end justify-center gap-1 rounded-t-md px-1 pt-1 cursor-pointer",
          "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2",
          selectedId === top.id && "ring-1 ring-accent/40",
        )}
        style={{ width: geo.totalWidthPx, minHeight: uPx * 1.4 }}
      >
        {top.devices.map((device) => (
          <SurfaceDevice
            key={device.id}
            device={device}
            face={face}
            uPx={uPx}
            selected={selectedId === device.id}
            highlighted={highlightedIds?.has(device.id)}
            dimmed={
              dimOthers &&
              selectedId !== device.id &&
              !highlightedIds?.has(device.id)
            }
            onSelect={onSelectDevice}
          />
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Header and footer                                                          */
/* -------------------------------------------------------------------------- */

function RackHeader({
  rack,
  selectedId,
  onSelectRack,
}: RackViewProps) {
  const form = rackFormFactor(rack.formFactor);

  return (
    <button
      type="button"
      onClick={() => onSelectRack(rack.id)}
      data-rack-header={rack.id}
      aria-label={`${rack.name} — ${form.label}. Open rack details.`}
      className={cn(
        "group max-w-full px-3 py-1.5 rounded-md border transition-colors text-center",
        "border-hairline bg-surface-1 hover:border-accent/50 hover:bg-surface-2",
        "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2",
        selectedId === rack.id && "border-accent ring-2 ring-accent/30",
      )}
    >
      <span className="block text-sm font-medium text-ink truncate">
        {rack.name}
      </span>
      <span className="block text-[10px] uppercase tracking-wide text-ink-muted mt-0.5">
        {form.label}
        {form.layout === "u" && ` · ${rack.uHeight}U`}
      </span>
    </button>
  );
}

function RackFooter({ rack }: { rack: LabRack }) {
  const form = rackFormFactor(rack.formFactor);
  if (form.layout !== "u" || rack.uHeight === 0) return null;

  const used = usedUnits(rack, rack.devices);
  const free = Math.max(0, rack.uHeight - used);

  /**
   * Devices in this rack that the frame cannot draw.
   *
   * `UnitRack` only renders what is on the rails with a position, so anything
   * unplaced silently disappeared — the rack looked emptier than the lab is.
   * Counted rather than drawn: there is nowhere to draw it, and saying it is
   * here is more honest than saying nothing.
   */
  const undrawn = rack.devices.filter(
    (d) => d.mountStyle === "rackmount" && d.uStart == null,
  ).length;

  return (
    <p className="text-[10px] text-ink-muted font-mono tabular-nums">
      {used}/{rack.uHeight}U used · {free}U free
      {undrawn > 0 && (
        <span className="font-sans">
          {" · "}
          {undrawn} not yet positioned
        </span>
      )}
    </p>
  );
}

/* -------------------------------------------------------------------------- */
/* Rack-unit layout                                                           */
/* -------------------------------------------------------------------------- */

function UnitRack({
  rack,
  face,
  uPx,
  selectedId,
  highlightedIds,
  dimOthers,
  onSelectDevice,
}: RackViewProps) {
  const geo = rackGeometry(rack, uPx);
  const compact = isCompact(uPx);
  const rows = Array.from({ length: rack.uHeight });
  // Unit numbers get their own gutter outside the frame: a rail is only about
  // ten pixels wide at default zoom, which is not enough for two digits.
  const showNumbers = uPx >= 16;
  const gutterPx = showNumbers ? Math.max(14, uPx * 0.7) : 0;

  // Devices are ordered by position so tabbing walks the rack top to bottom
  // rather than in whatever order the rows came back from the database.
  // Only what is on the rails: anything else in this rack has no position to
  // be drawn at, and is reachable through the editor's unplaced list.
  const ordered = rack.devices
    .filter((d) => d.mountStyle === "rackmount" && d.uStart != null)
    .sort((a, b) => (b.uStart ?? 0) - (a.uStart ?? 0));

  return (
    <div
      className="relative flex items-stretch"
      role="group"
      aria-label={`${rack.name} rack, ${rack.uHeight} units`}
    >
      {showNumbers && (
        <div
          className="shrink-0 relative"
          style={{ width: gutterPx, paddingTop: uPx * 0.3 }}
          aria-hidden="true"
        >
          {rows.map((_, i) => (
            <div
              key={i}
              className="absolute right-1 flex items-center justify-end"
              style={{ top: i * uPx + uPx * 0.3, height: uPx }}
            >
              <span
                className="font-mono text-ink-muted/60 select-none leading-none"
                style={{ fontSize: Math.max(7, Math.min(10, uPx * 0.34)) }}
              >
                {railLabel(rack, i)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div
        className="relative rounded-md bg-surface-1 border border-hairline shadow-panel"
        style={{ width: geo.totalWidthPx, padding: `${uPx * 0.3}px 0` }}
      >
      <div className="flex" style={{ height: geo.bodyHeightPx }}>
        <Rail rack={rack} geo={geo} compact={compact} />

        <div
          className="relative shrink-0"
          style={{ width: geo.bodyWidthPx }}
          data-rack-body={rack.id}
        >
          {/* Empty unit rows, which also give the eye a scale reference. */}
          {rows.map((_, i) => (
            <div
              key={i}
              className={cn(
                "absolute inset-x-0 border-b border-hairline/30",
                i % 3 === 2 && "border-hairline/50",
              )}
              style={{ top: i * uPx, height: uPx }}
            />
          ))}

          {ordered.map((device) => (
            <DeviceSlot
              key={device.id}
              device={device}
              rack={rack}
              face={face}
              uPx={uPx}
              selected={selectedId === device.id}
              selectedId={selectedId}
              highlighted={highlightedIds?.has(device.id)}
              dimmed={
                dimOthers &&
                selectedId !== device.id &&
                !highlightedIds?.has(device.id)
              }
              onSelect={onSelectDevice}
            />
          ))}
        </div>

        <Rail rack={rack} geo={geo} compact={compact} />
      </div>
      </div>
    </div>
  );
}

/**
 * A mounting rail, with the hole pattern the rack actually has.
 *
 * Square versus round holes is a real decision a homelabber makes — it decides
 * whether they need cage nuts — so it is drawn rather than only listed in the
 * rack's details.
 */
function Rail({
  rack,
  geo,
  compact,
}: {
  rack: LabRack;
  geo: ReturnType<typeof rackGeometry>;
  compact: boolean;
}) {
  const rows = Array.from({ length: rack.uHeight });
  const holeClass =
    rack.holeType === "square" ? "vr-hole-square" : "vr-hole-round";
  const holeSize = Math.max(2, geo.uPx * 0.13);

  return (
    <div
      className="vr-rail relative shrink-0"
      style={{ width: geo.railWidthPx }}
      aria-hidden="true"
    >
      {rows.map((_, i) => (
        <div
          key={i}
          className="absolute inset-x-0 flex items-center justify-center"
          style={{ top: i * geo.uPx, height: geo.uPx }}
        >
          {!compact && (
            <div className="flex flex-col items-center justify-between h-[72%]">
              {/* Three holes per unit, as EIA-310 specifies. */}
              <span
                className={holeClass}
                style={{ width: holeSize, height: holeSize }}
              />
              <span
                className={holeClass}
                style={{ width: holeSize, height: holeSize }}
              />
              <span
                className={holeClass}
                style={{ width: holeSize, height: holeSize }}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Surface layout (tables, floors, tops of racks)                             */
/* -------------------------------------------------------------------------- */

function SurfaceRack({
  rack,
  face,
  uPx,
  selectedId,
  dimOthers,
  highlightedIds,
  onSelectDevice,
}: RackViewProps) {
  const width = surfaceWidthPx(rack, uPx);

  return (
    <div
      className="relative rounded-md border border-hairline bg-surface-1 shadow-panel p-3"
      style={{ width: Math.max(180, width), minHeight: uPx * 4 }}
      role="group"
      aria-label={`${rack.name}, ${rack.devices.length} devices`}
    >
      <div className="flex flex-wrap items-end gap-2">
        {rack.devices.map((device) => (
          <SurfaceDevice
            key={device.id}
            device={device}
            face={face}
            uPx={uPx}
            selected={selectedId === device.id}
            highlighted={highlightedIds?.has(device.id)}
            // The same rule the rails use: something at the other end of a
            // cable is being pointed out, so dimming it at the same time as
            // ringing it says two opposite things at once.
            dimmed={
              dimOthers &&
              selectedId !== device.id &&
              !highlightedIds?.has(device.id)
            }
            onSelect={onSelectDevice}
          />
        ))}
        {rack.devices.length === 0 && (
          <p className="text-xs text-ink-muted py-4 w-full text-center">
            Nothing here yet.
          </p>
        )}
      </div>

      <SurfaceBar formFactor={rack.formFactor} />
    </div>
  );
}

function SurfaceDevice({
  device,
  face,
  uPx,
  selected,
  highlighted,
  dimmed,
  onSelect,
}: {
  device: LabDevice;
  face: "front" | "rear";
  uPx: number;
  selected: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
  onSelect: (id: string) => void;
}) {
  const type = deviceType(device.typeSlug);
  const { width, height } = surfaceTileSize(device.typeSlug, uPx);

  return (
    <button
      type="button"
      data-device-id={device.id}
      onClick={() => onSelect(device.id)}
      aria-label={
        device.children.length > 0
          ? `${device.name} — ${type.label}, ${device.children.length} attached: ${device.children
              .map((c) => c.name)
              .join(", ")}`
          : `${device.name} — ${type.label}`
      }
      aria-pressed={selected}
      className={cn(
        "vr-chassis relative rounded-[3px] overflow-hidden border border-chassis-edge/25",
        "transition-colors hover:border-accent/50",
        "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
        selected && "border-accent ring-2 ring-accent/40",
        highlighted && !selected && "border-accent/60",
        dimmed && "opacity-35",
      )}
      style={{ width, height }}
    >
      <Faceplate
        style={type.faceplate}
        typeSlug={device.typeSlug}
        uHeight={1}
        face={face}
        compact={uPx < 16}
        {...faceplateCounts(device)}
      />
      {/* A surface rack has no band above a device to draw children in, so
          both a shelf's contents and a board's HATs are badged here. */}
      <AttachedBadge device={device} compact={uPx < 16} />
      {uPx >= 18 && (
        <span className="absolute inset-x-0 bottom-0 px-1 pb-0.5 pt-2 text-[9px] leading-none truncate bg-gradient-to-t from-surface-0/85 to-transparent">
          {device.name}
        </span>
      )}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Cloud layout                                                               */
/* -------------------------------------------------------------------------- */

function CloudRack({
  rack,
  uPx,
  selectedId,
  dimOthers,
  highlightedIds,
  onSelectDevice,
}: RackViewProps) {
  return (
    <div
      className="rounded-md border border-dashed border-hairline-strong bg-surface-1/60 p-2.5 flex flex-col gap-1.5"
      style={{ width: Math.max(200, surfaceWidthPx(rack, uPx)) }}
      role="group"
      aria-label={`${rack.name}, ${rack.devices.length} cloud services`}
    >
      {rack.devices.map((device) => {
        const specs = device.specs.kind === "cloud" ? device.specs : null;
        return (
          <button
            key={device.id}
            type="button"
            data-device-id={device.id}
            onClick={() => onSelectDevice(device.id)}
            aria-pressed={selectedId === device.id}
            className={cn(
              "flex items-center gap-2 rounded border border-hairline bg-surface-2 px-2 py-1.5 text-left",
              "transition-colors hover:border-accent/50",
              "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
              selectedId === device.id && "border-accent ring-2 ring-accent/30",
              // Dimmed like everything else on the floor: a service that can
              // take the armed tunnel stays lit.
              dimOthers &&
                selectedId !== device.id &&
                !highlightedIds?.has(device.id) &&
                "opacity-35",
            )}
          >
            <Icon
              name={iconForDeviceType(device.typeSlug)}
              size={14}
              className="text-ink-muted"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-ink truncate">
                {device.name}
              </span>
              {specs?.provider && (
                <span className="block text-[10px] text-ink-muted truncate">
                  {specs.provider}
                  {specs.region ? ` · ${specs.region}` : ""}
                </span>
              )}
            </span>
          </button>
        );
      })}
      {rack.devices.length === 0 && (
        <p className="text-xs text-ink-muted py-3 text-center">
          No cloud services recorded.
        </p>
      )}
    </div>
  );
}

/** Devices with no rack at all, drawn as a loose group on the floor. */
export function LooseDeviceGroup({
  devices,
  face,
  uPx,
  selectedId,
  dimOthers,
  highlightedIds,
  onSelectDevice,
}: {
  devices: LabDevice[];
  face: "front" | "rear";
  uPx: number;
  selectedId: string | null;
  dimOthers?: boolean;
  /** Devices at the other end of the selected device's cables. */
  highlightedIds?: Set<string>;
  onSelectDevice: (id: string) => void;
}) {
  if (devices.length === 0) return null;

  return (
    // The bucket is not a rack and has no id, but it is one of the blocks the
    // floor lays out and can now be placed among them — so it is marked too.
    <div data-loose-group className="flex flex-col items-center gap-2 shrink-0">
      <div className="px-3 py-1.5 rounded-md border border-dashed border-hairline text-center">
        <span className="block text-sm font-medium text-ink">Freestanding</span>
        <span className="block text-[10px] uppercase tracking-wide text-ink-muted mt-0.5">
          Not in a rack
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2 max-w-64 justify-center">
        {devices.map((device) => (
          <SurfaceDevice
            key={device.id}
            device={device}
            face={face}
            uPx={uPx}
            selected={selectedId === device.id}
            highlighted={highlightedIds?.has(device.id)}
            dimmed={
              dimOthers &&
              selectedId !== device.id &&
              !highlightedIds?.has(device.id)
            }
            onSelect={onSelectDevice}
          />
        ))}
      </div>
    </div>
  );
}
