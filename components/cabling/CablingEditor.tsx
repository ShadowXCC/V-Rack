"use client";

import * as React from "react";
import { deleteCable, saveCable, savePort } from "@/lib/actions/lab";
import {
  ADAPTER_DEFS,
  CABLE_CATEGORIES,
  CABLE_CATEGORY_INFO,
  CABLE_TYPE_DEFS,
  asAdapter,
  cableCategory,
  checkConnection,
  nextLabel,
  typesIn,
  type Adapter,
  type CableCategory,
  type PortKind,
} from "@/lib/specs/cabling";
import { floorBlocks } from "@/lib/lab/floor";
import { flattenDevices, type Lab, type LabDevice } from "@/lib/lab/types";
import {
  cablesByPort,
  endFor,
  portOption,
  type LabPort,
  type RunStart,
} from "@/lib/lab/wiring";
import { useAction } from "@/lib/admin/useAction";
import { cn } from "@/lib/cn";
import { CableLayer } from "@/components/floor/CableLayer";
import { FloorStage, fitZoom } from "@/components/floor/FloorStage";
import { clampZoom, DEFAULT_U_PX } from "@/components/floor/geometry";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";
import { ToolButton, ToolToggle } from "@/components/ui/Toolbar";
import {
  CableForm,
  blankDraft,
  draftFromCable,
  draftPayload,
  type CableDraft,
} from "./CableForm";
import { fittingTypes } from "./CableTable";
import { PortPopover, type PortChoice } from "./PortPopover";

/**
 * Cabling, done on the floor.
 *
 * Arm a cable on the left, then click the two devices it joins and pick a
 * port on each. The rules in `lib/specs/cabling` decide what is offered, so
 * the only runs you can make are ones that would physically fit.
 *
 * With sticky on, the armed cable survives each connection and its label
 * counts on, which is what patching a row of servers into a switch wants.
 */

interface UndoEntry {
  cableId: string;
  category: CableCategory;
  /** The label the draft had when this cable took it. */
  label: string;
}

export function CablingEditor({
  lab,
  initialCategory,
}: {
  lab: Lab;
  initialCategory: CableCategory;
}) {
  const { pending, error, run, clear } = useAction();
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);

  const [category, setCategory] = React.useState(initialCategory);
  const [urlCategory, setUrlCategory] = React.useState(initialCategory);
  if (urlCategory !== initialCategory) {
    setUrlCategory(initialCategory);
    setCategory(initialCategory);
  }

  // One armed cable per category, so flicking to Power and back does not
  // lose a half-configured network run.
  const [drafts, setDrafts] = React.useState(
    () =>
      Object.fromEntries(CABLE_CATEGORIES.map((c) => [c, blankDraft(c)])) as Record<
        CableCategory,
        CableDraft
      >,
  );
  const draft = drafts[category];
  const setDraft = (next: CableDraft) =>
    setDrafts((all) => ({ ...all, [category]: next }));

  const [sticky, setSticky] = React.useState(false);
  const [selectCables, setSelectCables] = React.useState(false);
  const [showOthers, setShowOthers] = React.useState(false);
  // The rear, because that is where the ports are drawn.
  const [face, setFace] = React.useState<"front" | "rear">("rear");
  const [uPx, setUPx] = React.useState(DEFAULT_U_PX);
  const [from, setFrom] = React.useState<RunStart | null>(null);
  const [popoverId, setPopoverId] = React.useState<string | null>(null);
  const [selectedCableId, setSelectedCableId] = React.useState<string | null>(null);
  const [cableDraft, setCableDraft] = React.useState<CableDraft | null>(null);
  const [history, setHistory] = React.useState<UndoEntry[]>([]);
  const [hoveredCable, setHoveredCable] = React.useState<string | null>(null);

  const blocks = React.useMemo(() => floorBlocks(lab), [lab]);
  const devices = React.useMemo(() => flattenDevices(lab), [lab]);
  const deviceIndex = React.useMemo(
    () => new Map(devices.map((d) => [d.id, d])),
    [devices],
  );
  const byPort = React.useMemo(() => cablesByPort(lab.cables), [lab.cables]);
  const typeOf = (id: string) => deviceIndex.get(id)?.typeSlug ?? "generic";

  const selectedCable = selectedCableId
    ? (lab.cables.find((c) => c.id === selectedCableId) ?? null)
    : null;

  const choicesFor = React.useCallback(
    (device: LabDevice): PortChoice[] =>
      device.ports.map((port) => ({
        port,
        option: portOption(draft.medium, port, device, byPort, from),
      })),
    [draft.medium, byPort, from],
  );

  /* Everything with a port that would take the armed cable is lit, and the
     rest dims — so the floor itself answers "where can this go?". */
  const reachable = React.useMemo(() => {
    const ids = new Set<string>();
    for (const device of devices) {
      const usable = choicesFor(device).some(
        (c) => c.option.state === "ok" || c.option.state === "fix",
      );
      if (usable) ids.add(device.id);
    }
    return ids;
  }, [devices, choicesFor]);

  const highlightedIds = selectedCable
    ? new Set([selectedCable.a.deviceId, selectedCable.b.deviceId])
    : reachable;

  const mutedIds = React.useMemo(
    () =>
      showOthers
        ? undefined
        : new Set(
            lab.cables
              .filter((c) => cableCategory(c.medium) !== category)
              .map((c) => c.id),
          ),
    [lab.cables, category, showOthers],
  );

  const revision = `${uPx}|${face}|${lab.racks.length}|${devices.length}|${selectCables}`;

  /* ----------------------------------------------------------------------- */

  function chooseCategory(next: CableCategory) {
    setCategory(next);
    setFrom(null);
    setPopoverId(null);
  }

  function openDevice(id: string) {
    clear();
    setSelectedCableId(null);
    setPopoverId((current) => (current === id ? null : id));
  }

  function selectCable(id: string) {
    const cable = lab.cables.find((c) => c.id === id);
    if (!cable) return;
    setPopoverId(null);
    setSelectedCableId(id);
    setCableDraft(draftFromCable(cable));
  }

  function pick(device: LabDevice, port: Pick<LabPort, "id" | "label" | "kind">, adapter: Adapter | null) {
    const end: RunStart = {
      portId: port.id,
      portLabel: port.label,
      kind: port.kind,
      deviceId: device.id,
      deviceName: device.name,
      deviceTypeSlug: device.typeSlug,
      adapter,
    };
    if (!from) {
      setFrom(end);
      setPopoverId(null);
      return;
    }
    connect(from, end);
  }

  function connect(a: RunStart, b: RunStart) {
    const armed = draft;
    const armedCategory = category;
    run(
      () =>
        saveCable({
          aPortId: a.portId,
          bPortId: b.portId,
          aAdapter: a.adapter,
          bAdapter: b.adapter,
          ...draftPayload(armed),
        }),
      (saved) => {
        setHistory((h) => [...h, { cableId: saved.id, category: armedCategory, label: armed.label }]);
        setFrom(null);
        setPopoverId(null);
        setDrafts((all) => ({
          ...all,
          [armedCategory]: sticky
            ? { ...armed, label: nextLabel(armed.label) }
            : blankDraft(armedCategory),
        }));
      },
    );
  }

  function addPort(device: LabDevice, input: { label: string; kind: PortKind; face: "front" | "rear" }) {
    run(
      () =>
        savePort({
          deviceId: device.id,
          label: input.label,
          kind: input.kind,
          speedMbps: null,
          poe: "none",
          face: input.face,
          groupLabel: "",
          isUplink: false,
          notes: "",
        }),
      (saved) => pick(device, { id: saved.id, label: input.label, kind: input.kind }, null),
    );
  }

  function undo() {
    const last = history.at(-1);
    if (!last || pending) return;
    run(
      () => deleteCable({ id: last.cableId }),
      () => {
        setHistory((h) => h.slice(0, -1));
        if (selectedCableId === last.cableId) setSelectedCableId(null);
        // The label goes back to what it was, so the next cable takes the
        // number the undone one had.
        if (sticky) {
          setDrafts((all) => ({
            ...all,
            [last.category]: { ...all[last.category], label: last.label },
          }));
        }
      },
    );
  }

  function saveSelected() {
    if (!selectedCable || !cableDraft) return;
    const a = endFor({ kind: selectedCable.a.portKind }, { typeSlug: typeOf(selectedCable.a.deviceId) }, selectedCable.aAdapter);
    const b = endFor({ kind: selectedCable.b.portKind }, { typeSlug: typeOf(selectedCable.b.deviceId) }, selectedCable.bAdapter);
    const keepAdapters = checkConnection(cableDraft.medium, a, b).ok;
    run(() =>
      saveCable({
        id: selectedCable.id,
        aPortId: selectedCable.a.portId,
        bPortId: selectedCable.b.portId,
        aAdapter: keepAdapters ? asAdapter(selectedCable.aAdapter) : null,
        bAdapter: keepAdapters ? asAdapter(selectedCable.bAdapter) : null,
        ...draftPayload(cableDraft),
      }),
    );
  }

  function unplugSelected() {
    if (!selectedCable) return;
    const id = selectedCable.id;
    run(
      () => deleteCable({ id }),
      () => {
        setSelectedCableId(null);
        setHistory((h) => h.filter((e) => e.cableId !== id));
      },
    );
  }

  /* Keys: Esc backs out one step, S toggles sticky, 1–4 pick a category and
     Ctrl+Z undoes the last connection. Never while typing in a field. */
  const onKey = React.useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [contenteditable=true]")) return;

    if (event.key === "Escape") {
      if (popoverId) setPopoverId(null);
      else if (from) setFrom(null);
      else if (selectedCableId) setSelectedCableId(null);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "s" || event.key === "S") {
      setSticky((v) => !v);
      return;
    }
    const index = Number(event.key) - 1;
    if (Number.isInteger(index) && index >= 0 && index < CABLE_CATEGORIES.length) {
      chooseCategory(CABLE_CATEGORIES[index]!);
    }
  });

  React.useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  /* A click anywhere that is not a device or the popover puts the popover
     away. Devices handle their own clicks, which open the next one. */
  React.useEffect(() => {
    if (!popoverId) return;
    function onDown(event: PointerEvent) {
      const target = event.target as HTMLElement;
      if (target.closest("[data-port-popover], [data-device-id]")) return;
      setPopoverId(null);
    }
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [popoverId]);

  const popoverDevice = popoverId ? (deviceIndex.get(popoverId) ?? null) : null;
  const anchor = React.useCallback(
    () =>
      popoverId
        ? (contentRef.current
            ?.querySelector(`[data-device-id="${CSS.escape(popoverId)}"]`)
            ?.getBoundingClientRect() ?? null)
        : null,
    [popoverId],
  );

  const typeLabel = CABLE_TYPE_DEFS[draft.medium].label;

  return (
    <div className="flex flex-col lg:flex-row gap-4 min-h-0">
      {/* The armed cable */}
      <aside className="lg:w-72 shrink-0 flex flex-col gap-3">
        <div
          role="radiogroup"
          aria-label="Category"
          className="grid grid-cols-4 rounded-md border border-hairline overflow-hidden"
        >
          {CABLE_CATEGORIES.map((c, i) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => chooseCategory(c)}
              title={`${CABLE_CATEGORY_INFO[c].label} (${i + 1})`}
              className={cn(
                "h-9 flex flex-col items-center justify-center gap-0.5 text-[10px] transition-colors",
                category === c
                  ? "bg-accent text-accent-contrast font-medium"
                  : "bg-surface-1 text-ink-secondary hover:bg-surface-2",
              )}
            >
              <Icon name={CABLE_CATEGORY_INFO[c].icon} size={12} />
              {CABLE_CATEGORY_INFO[c].label}
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-hairline bg-surface-1 p-3 flex flex-col gap-3">
          <CableForm
            value={draft}
            onChange={setDraft}
            types={typesIn(category)}
            idPrefix="armed"
            narrow
          />
          <div className="flex items-center gap-2 border-t border-hairline pt-3">
            <ToolToggle
              label="Sticky"
              icon="lock"
              active={sticky}
              onClick={() => setSticky((v) => !v)}
              title="Keep this cable armed after each connection (S)"
            />
            <span className="flex-1" />
            <Button
              size="sm"
              onClick={undo}
              disabled={history.length === 0 || pending}
              title="Unplug the last cable made here (Ctrl+Z)"
            >
              <Icon name="history" size={12} />
              Undo
            </Button>
          </div>
        </div>

        {error && <Notice tone="danger">{error}</Notice>}

        {selectedCable && cableDraft ? (
          <div className="rounded-lg border border-accent/40 bg-surface-1 p-3 flex flex-col gap-3">
            <div className="flex items-start gap-2">
              <p className="text-xs text-ink flex-1 min-w-0">
                {selectedCable.a.deviceName}{" "}
                <span className="font-mono text-ink-muted">{selectedCable.a.portLabel}</span>
                {" → "}
                {selectedCable.b.deviceName}{" "}
                <span className="font-mono text-ink-muted">{selectedCable.b.portLabel}</span>
              </p>
              <button
                type="button"
                onClick={() => setSelectedCableId(null)}
                aria-label="Close"
                className="rounded p-1 text-ink-muted hover:text-ink"
              >
                <Icon name="close" size={12} />
              </button>
            </div>
            <CableForm
              value={cableDraft}
              onChange={setCableDraft}
              types={fittingTypes(
                endFor({ kind: selectedCable.a.portKind }, { typeSlug: typeOf(selectedCable.a.deviceId) }, selectedCable.aAdapter),
                endFor({ kind: selectedCable.b.portKind }, { typeSlug: typeOf(selectedCable.b.deviceId) }, selectedCable.bAdapter),
              )}
              idPrefix="picked"
              narrow
            />
            <div className="flex justify-between gap-2">
              <Button size="sm" variant="danger" onClick={unplugSelected} disabled={pending}>
                Unplug
              </Button>
              <Button size="sm" variant="primary" onClick={saveSelected} disabled={pending}>
                Save cable
              </Button>
            </div>
          </div>
        ) : (
          <div
            className="rounded-lg border border-hairline bg-surface-1 px-3 py-2.5 text-xs text-ink-secondary"
            aria-live="polite"
          >
            {from ? (
              <div className="flex items-center gap-2">
                <p className="flex-1 min-w-0">
                  From <span className="text-ink">{from.deviceName}</span>{" "}
                  <span className="font-mono">{from.portLabel}</span>
                  {from.adapter && ` + ${ADAPTER_DEFS[from.adapter].label}`}. Pick the other end.
                </p>
                <Button size="sm" onClick={() => setFrom(null)}>
                  Cancel
                </Button>
              </div>
            ) : reachable.size === 0 ? (
              <p>Nothing on the floor takes {typeLabel}. Add a port to a device first.</p>
            ) : (
              <p>Click a device to start a {typeLabel} run.</p>
            )}
          </div>
        )}
      </aside>

      {/* The floor */}
      <div className="flex-1 min-w-0 flex flex-col gap-3">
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
            <ToolButton label="Zoom out" icon="zoomOut" onClick={() => setUPx((v) => clampZoom(v - 3))} />
            <ToolButton label="Zoom in" icon="zoomIn" onClick={() => setUPx((v) => clampZoom(v + 3))} />
            <ToolButton
              label="Fit to width"
              icon="fit"
              onClick={() => setUPx((v) => fitZoom(scrollRef.current, contentRef.current, v))}
            />
          </div>
          <ToolToggle
            label="Select cables"
            icon="cable"
            active={selectCables}
            onClick={() => setSelectCables((v) => !v)}
            title="Click a cable to edit or unplug it. While on, cables sit in front of the devices."
          />
          <ToolToggle
            label="Other categories"
            icon="eye"
            active={showOthers}
            onClick={() => setShowOthers((v) => !v)}
            title="Draw other categories' cables at full strength"
          />
        </div>

        <FloorStage
          lab={lab}
          blocks={blocks}
          scrollRef={scrollRef}
          contentRef={contentRef}
          face={face}
          uPx={uPx}
          onZoom={setUPx}
          selectedId={from?.deviceId ?? popoverId}
          highlightedIds={highlightedIds}
          dimOthers
          onSelectDevice={openDevice}
          onSelectRack={() => {}}
          centred={false}
          className="min-h-[32rem] lg:h-[calc(100dvh-10rem)]"
        >
          <CableLayer
            cables={lab.cables}
            containerRef={contentRef}
            revision={revision}
            selectedDeviceId={null}
            hoveredCableId={hoveredCable}
            onHoverCable={setHoveredCable}
            visible
            interactive={selectCables}
            onSelectCable={selectCable}
            selectedCableId={selectedCableId}
            mutedIds={mutedIds}
          />
          {from && <RubberBand contentRef={contentRef} from={from} revision={revision} />}
        </FloorStage>
      </div>

      {popoverDevice && (
        <PortPopover
          key={popoverDevice.id}
          device={popoverDevice}
          type={draft.medium}
          choices={choicesFor(popoverDevice)}
          heading={
            from
              ? `Other end, from ${from.deviceName} ${from.portLabel}`
              : `First end of a ${typeLabel} run`
          }
          anchor={anchor}
          pending={pending}
          onPick={(port, adapter) => pick(popoverDevice, port, adapter)}
          onEditCable={selectCable}
          onAddPort={(input) => addPort(popoverDevice, input)}
          onClose={() => setPopoverId(null)}
        />
      )}
    </div>
  );
}

/**
 * The cable in hand: a line from the first end to the pointer, so it is
 * obvious a run is half made and where it started.
 */
function RubberBand({
  contentRef,
  from,
  revision,
}: {
  contentRef: React.RefObject<HTMLDivElement | null>;
  from: RunStart;
  revision: string;
}) {
  const [line, setLine] = React.useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  React.useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const startPoint = () => {
      const box = content.getBoundingClientRect();
      const el =
        content.querySelector(`[data-port-id="${CSS.escape(from.portId)}"]`) ??
        content.querySelector(`[data-device-id="${CSS.escape(from.deviceId)}"]`);
      const rect = el?.getBoundingClientRect();
      if (!rect) return null;
      return {
        x: rect.left - box.left + rect.width / 2,
        y: rect.top - box.top + rect.height / 2,
        box,
      };
    };

    function onMove(event: PointerEvent) {
      const start = startPoint();
      if (!start) return;
      setLine({
        x1: start.x,
        y1: start.y,
        x2: event.clientX - start.box.left,
        y2: event.clientY - start.box.top,
      });
    }

    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, [contentRef, from, revision]);

  if (!line) return null;
  return (
    <svg className="absolute inset-0 pointer-events-none overflow-visible" width="100%" height="100%" aria-hidden="true">
      <line
        {...line}
        stroke="var(--vr-accent)"
        strokeWidth={1.5}
        strokeDasharray="5 4"
        strokeLinecap="round"
      />
      <circle cx={line.x1} cy={line.y1} r={3.5} fill="var(--vr-accent)" />
    </svg>
  );
}
