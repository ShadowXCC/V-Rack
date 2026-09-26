"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { floorBlocks } from "@/lib/lab/floor";
import type { Lab, LabDevice, LabRack } from "@/lib/lab/types";
import { flattenDevices } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { ToolButton, ToolToggle } from "@/components/ui/Toolbar";
import { CableLayer, CableLegend } from "./CableLayer";
import { DetailPanel } from "./DetailPanel";
import { LooseDeviceGroup, RackView } from "./RackView";
import { clampZoom, DEFAULT_U_PX } from "./geometry";

/**
 * The floor: every rack laid out side by side, with pan and zoom, the cable
 * overlay, and the detail panel.
 *
 * Selection lives in the URL rather than component state, so a panel is a
 * shareable link and the browser's back button steps back through what you
 * looked at — which matters when the whole point is showing this to someone.
 */

export interface FloorCanvasProps {
  lab: Lab;
  /** Kiosk tour is offered only when the hoster has enabled it. */
  kioskEnabled?: boolean;
  kioskDwellMs?: number;
  /** Idle time before the tour starts itself. 0 never starts it. */
  kioskIdleMs?: number;
  /**
   * Rack purposes and device notes, rendered from Markdown on the server.
   *
   * Both fields are Markdown and both were shown as plain text, because this is
   * a client component and the renderer is server-only.
   */
  prose?: Record<string, string>;
}

type Selection =
  | { kind: "device"; id: string }
  | { kind: "rack"; id: string }
  | null;

function parseSelection(value: string | null): Selection {
  if (!value) return null;
  const [kind, id] = value.split(":");
  if (!id) return null;
  if (kind === "device") return { kind: "device", id };
  if (kind === "rack") return { kind: "rack", id };
  return null;
}

export function FloorCanvas({
  lab,
  kioskEnabled = false,
  kioskDwellMs = 6000,
  kioskIdleMs = 0,
  prose,
}: FloorCanvasProps) {
  const router = useRouter();
  const params = useSearchParams();

  const selection = parseSelection(params.get("sel"));
  const [face, setFace] = React.useState<"front" | "rear">("front");
  const [uPx, setUPx] = React.useState(DEFAULT_U_PX);
  const [showCables, setShowCables] = React.useState(true);
  const [inspectCables, setInspectCables] = React.useState(false);
  const [hoveredCable, setHoveredCable] = React.useState<string | null>(null);
  // Seeded from the URL, because the tour writes `kiosk=1` into it on every
  // tick: without reading it back, a shared or reloaded kiosk link opened on a
  // selected device with the tour stopped.
  const [kiosk, setKiosk] = React.useState(
    () => kioskEnabled && params.get("kiosk") === "1",
  );
  const [dragging, setDragging] = React.useState(false);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);

  // Everything standing on the floor, left to right — racks, locations, the
  // cloud and the loose group, in the one order the config tool arranges.
  const blocks = React.useMemo(() => floorBlocks(lab), [lab]);

  const devices = React.useMemo(() => flattenDevices(lab), [lab]);
  const deviceIndex = React.useMemo(
    () => new Map(devices.map((d) => [d.id, d])),
    [devices],
  );
  const rackIndex = React.useMemo(
    () => new Map(lab.racks.map((r) => [r.id, r])),
    [lab.racks],
  );

  const selectedDevice: LabDevice | null =
    selection?.kind === "device" ? (deviceIndex.get(selection.id) ?? null) : null;
  const selectedRack: LabRack | null =
    selection?.kind === "rack" ? (rackIndex.get(selection.id) ?? null) : null;

  /* Devices at the other end of a selected device's cables get highlighted, so
     clicking a switch shows you everything plugged into it at a glance. */
  const highlightedIds = React.useMemo(() => {
    if (!selectedDevice) return new Set<string>();
    const ids = new Set<string>();
    for (const cable of lab.cables) {
      if (cable.a.deviceId === selectedDevice.id) ids.add(cable.b.deviceId);
      if (cable.b.deviceId === selectedDevice.id) ids.add(cable.a.deviceId);
    }
    return ids;
  }, [lab.cables, selectedDevice]);

  const select = React.useCallback(
    (next: Selection) => {
      const search = new URLSearchParams(params.toString());
      if (next) search.set("sel", `${next.kind}:${next.id}`);
      else search.delete("sel");
      const query = search.toString();
      router.replace(query ? `?${query}` : "?", { scroll: false });
    },
    [params, router],
  );

  const selectDevice = React.useCallback(
    (id: string) => {
      setKiosk(false);
      select({ kind: "device", id });
    },
    [select],
  );

  const selectRack = React.useCallback(
    (id: string) => {
      setKiosk(false);
      select({ kind: "rack", id });
    },
    [select],
  );

  const clearSelection = React.useCallback(() => select(null), [select]);

  /**
   * Anything that moves a device on screen invalidates the cable layer's
   * measured anchor positions. Rather than bumping a counter from an effect —
   * which costs an extra render pass every time — the inputs are composed into
   * a key the layer can depend on directly.
   */
  const revision = `${uPx}|${face}|${selection?.kind ?? ""}:${selection?.id ?? ""}|${lab.racks.length}|${showCables}`;

  /* ----------------------------------------------------------------------- */
  /* Zoom and pan                                                            */
  /* ----------------------------------------------------------------------- */

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    function onWheel(event: WheelEvent) {
      // Only hijack the wheel when a modifier is held; plain scrolling should
      // still scroll the page, which is what people expect on a long floor.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setUPx((current) => clampZoom(current - Math.sign(event.deltaY) * 2));
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const drag = React.useRef<{ x: number; scrollLeft: number } | null>(null);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    // Dragging the background pans; dragging a device must not.
    if ((event.target as HTMLElement).closest("button, a")) return;
    const el = scrollRef.current;
    if (!el) return;
    drag.current = { x: event.clientX, scrollLeft: el.scrollLeft };
    setDragging(true);
    el.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!drag.current || !el) return;
    el.scrollLeft = drag.current.scrollLeft - (event.clientX - drag.current.x);
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    drag.current = null;
    setDragging(false);
    scrollRef.current?.releasePointerCapture(event.pointerId);
  }

  function fitToWidth() {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    const ratio = el.clientWidth / Math.max(1, content.scrollWidth);
    setUPx((current) => clampZoom(Math.floor(current * ratio * 0.95)));
  }

  /* ----------------------------------------------------------------------- */
  /* Kiosk tour                                                              */
  /* ----------------------------------------------------------------------- */

  // Walked in the order the floor is drawn in, so the tour moves along the
  // room rather than through whatever order the racks were created in. A rack's
  // lid is toured with the rack it sits on, which is where it is drawn.
  const tourStops = React.useMemo(() => {
    const stops: Selection[] = [];
    for (const block of blocks) {
      if (block.kind === "loose") {
        for (const device of block.devices) {
          stops.push({ kind: "device", id: device.id });
        }
        continue;
      }
      stops.push({ kind: "rack", id: block.rack.id });
      for (const device of block.rack.devices) {
        stops.push({ kind: "device", id: device.id });
      }
      const lid = lab.racks.find((r) => r.sitsOnRackId === block.rack.id);
      for (const device of lid?.devices ?? []) {
        stops.push({ kind: "device", id: device.id });
      }
    }
    return stops;
  }, [blocks, lab.racks]);

  React.useEffect(() => {
    if (!kiosk || tourStops.length === 0) return;

    let index = 0;
    const timer = setInterval(() => {
      index = (index + 1) % tourStops.length;
      const stop = tourStops[index]!;
      const search = new URLSearchParams();
      search.set("sel", `${stop.kind}:${stop.id}`);
      search.set("kiosk", "1");
      router.replace(`?${search.toString()}`, { scroll: false });
    }, kioskDwellMs);

    return () => clearInterval(timer);
  }, [kiosk, tourStops, kioskDwellMs, router]);

  /**
   * Start the tour on an untouched display.
   *
   * `kioskIdleMs` has been in the database and the lab file from the start with
   * nothing reading it, so a wall display never started itself. Any real input
   * resets the clock, and stops a tour already running — someone who reaches for
   * the screen wants to look at something, not be moved along.
   */
  React.useEffect(() => {
    if (!kioskEnabled || kioskIdleMs <= 0) return;

    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setKiosk(true), kioskIdleMs);
    };

    const onInput = () => {
      setKiosk(false);
      arm();
    };

    arm();
    // Capture, so a click on a device still counts as being touched.
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const name of events) {
      window.addEventListener(name, onInput, { capture: true, passive: true });
    }
    return () => {
      clearTimeout(timer);
      for (const name of events) {
        window.removeEventListener(name, onInput, { capture: true });
      }
    };
  }, [kioskEnabled, kioskIdleMs]);

  /* Scroll whatever is selected into view, including during the tour. */
  React.useEffect(() => {
    if (!selection) return;
    const el = contentRef.current?.querySelector<HTMLElement>(
      selection.kind === "device"
        ? `[data-device-id="${CSS.escape(selection.id)}"]`
        : `[data-rack-header="${CSS.escape(selection.id)}"]`,
    );
    el?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [selection]);

  const panelOpen = Boolean(selectedDevice || selectedRack);
  const cableMedia = lab.cables.map((c) => c.medium);

  return (
    <div className="flex flex-col gap-3 min-h-0 flex-1">
      <FloorToolbar
        face={face}
        onFaceChange={setFace}
        uPx={uPx}
        onZoom={(delta) => setUPx((v) => clampZoom(v + delta))}
        onFit={fitToWidth}
        showCables={showCables}
        onToggleCables={() => setShowCables((v) => !v)}
        inspectCables={inspectCables}
        onToggleInspect={() => setInspectCables((v) => !v)}
        kioskEnabled={kioskEnabled}
        kiosk={kiosk}
        onToggleKiosk={() => setKiosk((v) => !v)}
        cableMedia={cableMedia}
      />

      <div className="flex flex-col lg:flex-row gap-4 min-h-0 flex-1">
        <div
          ref={scrollRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={cn(
            "relative flex-1 min-w-0 overflow-x-auto overflow-y-auto rounded-lg",
            "bg-surface-0 border border-hairline",
            dragging ? "cursor-grabbing" : "cursor-grab",
          )}
          style={{ ["--vr-u-px" as string]: `${uPx}px` }}
        >
          <div
            ref={contentRef}
            className={cn(
              "relative flex items-start gap-8 p-6 min-h-full w-max",
              // With nothing selected the floor centres itself; once a panel is
              // open it shifts left so the racks and the panel share the space.
              !panelOpen && "mx-auto justify-center",
            )}
            style={{ minWidth: "100%" }}
          >
            {/* One sequence, so the loose group stands where it was put rather
                than always after everything else. A rack's top is drawn on the
                rack it belongs to, so it is handed over rather than laid out as
                a container of its own — `floorBlocks` leaves it out. */}
            {blocks.map((block) =>
              block.kind === "loose" ? (
                <LooseDeviceGroup
                  key={block.id}
                  devices={block.devices}
                  face={face}
                  uPx={uPx}
                  selectedId={selection?.id ?? null}
                  dimOthers={Boolean(selectedDevice)}
                  highlightedIds={highlightedIds}
                  onSelectDevice={selectDevice}
                />
              ) : (
                <RackView
                  key={block.id}
                  rack={block.rack}
                  topLocation={
                    lab.racks.find((r) => r.sitsOnRackId === block.rack.id) ??
                    null
                  }
                  face={face}
                  uPx={uPx}
                  selectedId={selection?.id ?? null}
                  highlightedIds={highlightedIds}
                  dimOthers={Boolean(selectedDevice)}
                  onSelectDevice={selectDevice}
                  onSelectRack={selectRack}
                />
              ),
            )}

            <CableLayer
              cables={lab.cables}
              containerRef={contentRef}
              revision={revision}
              selectedDeviceId={selectedDevice?.id ?? null}
              hoveredCableId={hoveredCable}
              onHoverCable={setHoveredCable}
              visible={showCables}
              interactive={showCables && inspectCables}
            />

            {lab.racks.length === 0 && lab.looseDevices.length === 0 && (
              <div className="flex-1 flex items-center justify-center py-20">
                <p className="text-sm text-ink-muted">
                  No racks have been set up yet.
                </p>
              </div>
            )}
          </div>
        </div>

        {panelOpen && (
          <DetailPanel
            device={selectedDevice}
            rack={selectedRack}
            cables={lab.cables}
            rackOf={(deviceId) => {
              const device = deviceIndex.get(deviceId);
              return device?.rackId ? (rackIndex.get(device.rackId) ?? null) : null;
            }}
            hostOf={(deviceId) => {
              const device = deviceIndex.get(deviceId);
              return device?.parentDeviceId
                ? (deviceIndex.get(device.parentDeviceId) ?? null)
                : null;
            }}
            zoneOf={(rack) =>
              lab.zones.find((zone) => zone.id === rack.zoneId) ?? null
            }
            prose={prose}
            onClose={clearSelection}
            onSelectDevice={selectDevice}
          />
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function FloorToolbar({
  face,
  onFaceChange,
  uPx,
  onZoom,
  onFit,
  showCables,
  onToggleCables,
  inspectCables,
  onToggleInspect,
  kioskEnabled,
  kiosk,
  onToggleKiosk,
  cableMedia,
}: {
  face: "front" | "rear";
  onFaceChange: (face: "front" | "rear") => void;
  uPx: number;
  onZoom: (delta: number) => void;
  onFit: () => void;
  showCables: boolean;
  onToggleCables: () => void;
  inspectCables: boolean;
  onToggleInspect: () => void;
  kioskEnabled: boolean;
  kiosk: boolean;
  onToggleKiosk: () => void;
  cableMedia: string[];
}) {
  return (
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
            onClick={() => onFaceChange(value)}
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
        <ToolButton label="Zoom out" icon="zoomOut" onClick={() => onZoom(-3)} />
        <span className="px-2 h-8 flex items-center text-[11px] font-mono text-ink-muted border-x border-hairline">
          {Math.round((uPx / DEFAULT_U_PX) * 100)}%
        </span>
        <ToolButton label="Zoom in" icon="zoomIn" onClick={() => onZoom(3)} />
        <ToolButton label="Fit to width" icon="fit" onClick={onFit} />
      </div>

      <ToolToggle
        label="Cables"
        icon="cable"
        active={showCables}
        onClick={onToggleCables}
      />

      {showCables && (
        <ToolToggle
          label="Inspect"
          icon="search"
          active={inspectCables}
          onClick={onToggleInspect}
          title="Hover individual cables. While on, cables sit in front of the devices."
        />
      )}

      {kioskEnabled && (
        <ToolToggle
          label={kiosk ? "Stop tour" : "Start tour"}
          icon={kiosk ? "pause" : "play"}
          active={kiosk}
          onClick={onToggleKiosk}
        />
      )}

      <div className="ml-auto">
        <CableLegend media={cableMedia} />
      </div>
    </div>
  );
}

