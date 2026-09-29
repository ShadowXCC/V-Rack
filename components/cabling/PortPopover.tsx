"use client";

import * as React from "react";
import {
  ADAPTER_DEFS,
  CABLE_TYPE_DEFS,
  PORT_KINDS,
  checkEnd,
  portKindLabel,
  type Adapter,
  type CableType,
  type PortKind,
} from "@/lib/specs/cabling";
import type { LabDevice } from "@/lib/lab/types";
import { farEnd, type LabPort, type PortOption } from "@/lib/lab/wiring";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/**
 * A device's ports, as the armed cable sees them.
 *
 * Opened by clicking a device on the floor. What will take the cable comes
 * first; what is in use says where it goes and offers the cable for editing;
 * what will not fit says why. A device with nowhere to plug in can be given a
 * port on the spot.
 */

export interface PortChoice {
  port: LabPort;
  option: PortOption;
}

export function PortPopover({
  device,
  type,
  choices,
  heading,
  anchor,
  pending,
  onPick,
  onEditCable,
  onAddPort,
  onClose,
}: {
  device: LabDevice;
  type: CableType;
  choices: PortChoice[];
  heading: string;
  /** Where the device is on screen, re-read as the floor scrolls. */
  anchor: () => DOMRect | null;
  pending: boolean;
  onPick: (port: Pick<LabPort, "id" | "label" | "kind">, adapter: Adapter | null) => void;
  onEditCable: (cableId: string) => void;
  onAddPort: (input: { label: string; kind: PortKind; face: "front" | "rear" }) => void;
  onClose: () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [position, setPosition] = React.useState<{ left: number; top: number } | null>(null);
  const [adding, setAdding] = React.useState(false);

  // Only connectors this cable plugs straight into, and that this device can
  // have at all — which for a cloud service is a tunnel and nothing else.
  const addable = React.useMemo(
    () =>
      PORT_KINDS.filter(
        (k) => checkEnd(type, { kind: k, deviceTypeSlug: device.typeSlug }).ok,
      ),
    [type, device.typeSlug],
  );

  /* Kept beside the device through scrolling and zooming. It lives outside
     the floor's scroller so its clicks never start a pan. */
  React.useLayoutEffect(() => {
    function place() {
      const rect = anchor();
      const box = ref.current;
      if (!rect || !box) return;
      const width = box.offsetWidth;
      const height = box.offsetHeight;
      const gap = 8;
      const fitsRight = rect.right + gap + width <= window.innerWidth - gap;
      const left = fitsRight
        ? rect.right + gap
        : Math.max(gap, rect.left - gap - width);
      const top = Math.min(
        Math.max(gap, rect.top),
        Math.max(gap, window.innerHeight - height - gap),
      );
      setPosition({ left, top });
    }
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchor, adding, choices.length]);

  // Focus lands on the first port that will take the cable, so the whole
  // run can be made from the keyboard.
  React.useEffect(() => {
    ref.current
      ?.querySelector<HTMLButtonElement>("button[data-port-choice]:not(:disabled)")
      ?.focus();
  }, [device.id]);

  const usable = choices.filter((c) => c.option.state === "ok" || c.option.state === "fix");
  const taken = choices.filter((c) => c.option.state === "full");
  const other = choices.filter((c) => c.option.state === "no");

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Ports on ${device.name}`}
      data-port-popover
      className={cn(
        "fixed z-50 w-72 max-h-[70vh] overflow-y-auto rounded-lg border border-hairline-strong",
        "bg-surface-1 shadow-xl p-2 flex flex-col gap-2",
        !position && "invisible",
      )}
      style={position ?? { left: 0, top: 0 }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex items-start gap-2 px-1">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-ink truncate">{device.name}</p>
          <p className="text-[11px] text-ink-muted">{heading}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-ink-muted hover:text-ink"
        >
          <Icon name="close" size={12} />
        </button>
      </div>

      {usable.length > 0 && (
        <Group title="Takes this cable">
          {usable.map(({ port, option }) => (
            <li key={port.id}>
              <button
                type="button"
                data-port-choice
                disabled={pending}
                onClick={() =>
                  onPick(port, option.state === "fix" ? option.adapter : null)
                }
                className="w-full flex items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent/12 focus-visible:bg-accent/12 focus-visible:outline-none"
              >
                <span className="text-xs font-mono text-ink truncate flex-1">{port.label}</span>
                <span className="text-[10px] text-ink-muted">{portKindLabel(port.kind)}</span>
                {option.state === "fix" && (
                  <span className="text-[10px] text-accent">
                    + {ADAPTER_DEFS[option.adapter].label}
                  </span>
                )}
              </button>
            </li>
          ))}
        </Group>
      )}

      {usable.length === 0 && !adding && (
        <p className="px-2 text-xs text-ink-secondary">
          Nothing here takes {CABLE_TYPE_DEFS[type].label}.
        </p>
      )}

      {taken.length > 0 && (
        <Group title="In use">
          {taken.map(({ port, option }) => {
            if (option.state !== "full") return null;
            const far = farEnd(option.cable, port.id);
            return (
              <li key={port.id} className="flex items-center gap-2 px-2 py-1">
                <span className="text-xs font-mono text-ink-secondary truncate w-20 shrink-0">
                  {port.label}
                </span>
                <span className="text-[10px] text-ink-muted truncate flex-1">
                  → {far.deviceName} {far.portLabel}
                </span>
                <button
                  type="button"
                  onClick={() => onEditCable(option.cable.id)}
                  aria-label={`Edit the cable in ${port.label}`}
                  className="rounded p-1 text-ink-muted hover:text-accent"
                >
                  <Icon name="edit" size={11} />
                </button>
              </li>
            );
          })}
        </Group>
      )}

      {other.length > 0 && (
        <Group title="Won't fit">
          {other.map(({ port, option }) => (
            <li
              key={port.id}
              className="flex items-center gap-2 px-2 py-1 text-ink-muted"
              title={option.state === "no" ? option.reason : undefined}
            >
              <span className="text-xs font-mono truncate w-20 shrink-0">{port.label}</span>
              <span className="text-[10px] truncate flex-1">
                {option.state === "no" ? option.reason : ""}
              </span>
            </li>
          ))}
        </Group>
      )}

      {addable.length === 0 ? (
        <p className="px-1 text-[11px] text-ink-muted">Only takes a tunnel.</p>
      ) : adding ? (
        <AddPortForm
          type={type}
          kinds={addable}
          pending={pending}
          onCancel={() => setAdding(false)}
          onAdd={(input) => {
            onAddPort(input);
            setAdding(false);
          }}
        />
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setAdding(true)} className="self-start">
          <Icon name="plus" size={12} />
          Add port
        </Button>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="px-2 pb-0.5 text-[10px] uppercase tracking-wide text-ink-muted">{title}</p>
      <ul className="flex flex-col">{children}</ul>
    </div>
  );
}

function AddPortForm({
  type,
  kinds,
  pending,
  onAdd,
  onCancel,
}: {
  type: CableType;
  kinds: PortKind[];
  pending: boolean;
  onAdd: (input: { label: string; kind: PortKind; face: "front" | "rear" }) => void;
  onCancel: () => void;
}) {
  const preferred = CABLE_TYPE_DEFS[type].defaultKind;
  const [kind, setKind] = React.useState<PortKind>(
    kinds.includes(preferred) ? preferred : (kinds[0] ?? "other"),
  );
  const [label, setLabel] = React.useState("");
  const [face, setFace] = React.useState<"front" | "rear">("rear");

  return (
    <form
      className="flex flex-col gap-2 rounded border border-hairline p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (label.trim()) onAdd({ label: label.trim(), kind, face });
      }}
    >
      <p className="text-[11px] font-medium text-ink">New port</p>
      <input
        aria-label="Port label"
        autoFocus
        value={label}
        placeholder="Label"
        onChange={(e) => setLabel(e.target.value)}
        className="h-8 rounded border border-hairline bg-surface-2 px-2 text-xs text-ink"
      />
      <div className="flex gap-2">
        <select
          aria-label="Connector"
          value={kind}
          onChange={(e) => setKind(e.target.value as PortKind)}
          className="h-8 flex-1 min-w-0 rounded border border-hairline bg-surface-2 px-1 text-xs text-ink"
        >
          {kinds.map((k) => (
            <option key={k} value={k}>
              {portKindLabel(k)}
            </option>
          ))}
        </select>
        <select
          aria-label="Face"
          value={face}
          onChange={(e) => setFace(e.target.value as "front" | "rear")}
          className="h-8 rounded border border-hairline bg-surface-2 px-1 text-xs text-ink"
        >
          <option value="rear">Rear</option>
          <option value="front">Front</option>
        </select>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={pending || !label.trim()}>
          Add and use
        </Button>
      </div>
    </form>
  );
}
