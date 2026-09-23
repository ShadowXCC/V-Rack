"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import type { WanLink } from "@/db/schema";
import type { Lab, LabDevice, LabRack } from "@/lib/lab/types";
import { flattenDevices } from "@/lib/lab/types";
import type { Topology } from "@/lib/lab/topology";
import { cn } from "@/lib/cn";
import { DetailPanel } from "@/components/floor/DetailPanel";
import { Notice } from "@/components/ui/Primitives";
import { ToolAction, ToolButton } from "@/components/ui/Toolbar";
import { TopologyGraph } from "./TopologyGraph";
import { DEFAULT_ZOOM, clampZoom, layoutTopology } from "./layout";
import {
  buildExportSvg,
  downloadPng,
  downloadSvg,
  exportFilename,
} from "./exportGraph";

/**
 * The network map: pan, zoom, and the detail panel.
 *
 * Selection lives in the URL under the same `?sel=kind:id` key the floor uses,
 * so a link to a device means the same thing on both pages and the back button
 * steps through what you looked at.
 */

export interface TopologyCanvasProps {
  lab: Lab;
  topology: Topology;
  /** Export controls are offered only when the hoster has enabled them. */
  exportEnabled?: boolean;
}

type Selection =
  | { kind: "device"; id: string }
  | { kind: "rack"; id: string }
  | { kind: "wan"; id: string }
  | null;

function parseSelection(value: string | null): Selection {
  if (!value) return null;
  const [kind, id] = value.split(":");
  if (!id) return null;
  if (kind === "device") return { kind: "device", id };
  if (kind === "rack") return { kind: "rack", id };
  if (kind === "wan") return { kind: "wan", id };
  return null;
}

/** Nodes are device ids, except the synthetic internet ones. */
function nodeIdFor(selection: Selection): string | null {
  if (!selection) return null;
  if (selection.kind === "wan") return `wan:${selection.id}`;
  if (selection.kind === "device") return selection.id;
  return null;
}

function selectionForNode(nodeId: string): Selection {
  return nodeId.startsWith("wan:")
    ? { kind: "wan", id: nodeId.slice(4) }
    : { kind: "device", id: nodeId };
}

export function TopologyCanvas({
  lab,
  topology,
  exportEnabled = false,
}: TopologyCanvasProps) {
  const router = useRouter();
  const params = useSearchParams();

  const selection = parseSelection(params.get("sel"));
  const [zoom, setZoom] = React.useState(DEFAULT_ZOOM);
  const [dragging, setDragging] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [printing, setPrinting] = React.useState<string | null>(null);

  const scrollRef = React.useRef<HTMLDivElement>(null);

  const layout = React.useMemo(() => layoutTopology(topology), [topology]);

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
  const selectedWan: WanLink | null =
    selection?.kind === "wan"
      ? (lab.wanLinks.find((link) => link.id === selection.id) ?? null)
      : null;

  const selectedNodeId = nodeIdFor(selection);

  /* Nodes at the other end of the selected node's links, so clicking a switch
     shows everything plugged into it at a glance. */
  const neighbourIds = React.useMemo(() => {
    const ids = new Set<string>();
    if (!selectedNodeId) return ids;
    for (const edge of topology.edges) {
      if (edge.from === selectedNodeId) ids.add(edge.to);
      if (edge.to === selectedNodeId) ids.add(edge.from);
    }
    return ids;
  }, [selectedNodeId, topology.edges]);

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

  const selectNode = React.useCallback(
    (nodeId: string) => {
      const next = selectionForNode(nodeId);
      // Clicking the open node again closes the panel, as it did before the
      // panel existed and the click only toggled the dimming.
      select(nodeId === selectedNodeId ? null : next);
    },
    [select, selectedNodeId],
  );

  const selectDevice = React.useCallback(
    (id: string) => select({ kind: "device", id }),
    [select],
  );

  const clearSelection = React.useCallback(() => select(null), [select]);

  /* ----------------------------------------------------------------------- */
  /* Zoom and pan                                                            */
  /* ----------------------------------------------------------------------- */

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    function onWheel(event: WheelEvent) {
      // Only hijack the wheel when a modifier is held; plain scrolling should
      // still scroll the page, which is what the floor does too.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((current) =>
        clampZoom(current * (event.deltaY > 0 ? 1 / 1.1 : 1.1)),
      );
    }

    // React's onWheel is passive, so preventDefault there would warn and do
    // nothing. This has to be bound by hand.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const drag = React.useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    // Dragging the background pans; dragging a node must not.
    if ((event.target as HTMLElement).closest("button, a")) return;
    const el = scrollRef.current;
    if (!el) return;
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
    setDragging(true);
    el.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!drag.current || !el) return;
    el.scrollLeft = drag.current.scrollLeft - (event.clientX - drag.current.x);
    el.scrollTop = drag.current.scrollTop - (event.clientY - drag.current.y);
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    drag.current = null;
    setDragging(false);
    scrollRef.current?.releasePointerCapture(event.pointerId);
  }

  function fitToWidth() {
    const el = scrollRef.current;
    if (!el || layout.totalWidth === 0) return;
    setZoom(clampZoom((el.clientWidth / layout.totalWidth) * 0.95));
  }

  /* Keep the selected node in view, including when it was chosen from the
     panel rather than by clicking the graph. */
  React.useEffect(() => {
    if (!selectedNodeId) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(
      `[data-node-id="${CSS.escape(selectedNodeId)}"]`,
    );
    el?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [selectedNodeId]);

  /* ----------------------------------------------------------------------- */
  /* Export                                                                  */
  /* ----------------------------------------------------------------------- */

  function makeSvg() {
    return buildExportSvg(layout, topology, {
      title: `${lab.settings.siteTitle} — network`,
      subtitle: `${topology.nodes.length} devices · ${topology.edges.length} links · ${new Date().toLocaleDateString()}`,
    });
  }

  function onExportSvg() {
    setError(null);
    try {
      downloadSvg(makeSvg(), exportFilename(lab.settings.siteTitle, "svg"));
    } catch {
      setError("The diagram could not be exported.");
    }
  }

  async function onExportPng() {
    setError(null);
    try {
      await downloadPng(makeSvg(), exportFilename(lab.settings.siteTitle, "png"));
    } catch {
      setError("The diagram could not be turned into an image.");
    }
  }

  function onPrint() {
    setError(null);
    try {
      setPrinting(makeSvg());
    } catch {
      setError("The diagram could not be prepared for printing.");
    }
  }

  /* The print sheet has to be in the document and painted before the dialog
     opens, so printing waits for a frame rather than firing inline. */
  React.useEffect(() => {
    if (!printing) return;
    let cancelled = false;
    const outer = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (cancelled) return;
        window.print();
        setPrinting(null);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(outer);
    };
  }, [printing]);

  const panelOpen = Boolean(selectedDevice || selectedRack || selectedWan);

  if (topology.nodes.length === 0) return null;

  return (
    <div className="flex flex-col gap-3 min-h-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-hairline overflow-hidden">
          <ToolButton
            label="Zoom out"
            icon="zoomOut"
            onClick={() => setZoom((v) => clampZoom(v / 1.2))}
          />
          <span className="px-2 h-8 flex items-center text-[11px] font-mono text-ink-muted border-x border-hairline tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <ToolButton
            label="Zoom in"
            icon="zoomIn"
            onClick={() => setZoom((v) => clampZoom(v * 1.2))}
          />
          <ToolButton label="Fit to width" icon="fit" onClick={fitToWidth} />
        </div>

        {exportEnabled && (
          <div
            className="inline-flex rounded-md border border-hairline overflow-hidden"
            role="group"
            aria-label="Export the network map"
          >
            <ToolAction
              label="SVG"
              icon="download"
              onClick={onExportSvg}
              title="Download as a scalable vector image"
            />
            <span className="w-px bg-hairline" aria-hidden="true" />
            <ToolAction
              label="PNG"
              onClick={onExportPng}
              title="Download as an image"
            />
            <span className="w-px bg-hairline" aria-hidden="true" />
            <ToolAction
              label="Print / PDF"
              onClick={onPrint}
              title="Print the diagram, or save it as a PDF"
            />
          </div>
        )}

        <p className="ml-auto text-[10px] text-ink-muted hidden sm:block">
          Drag to pan · Ctrl+scroll to zoom
        </p>
      </div>

      {error && (
        <Notice tone="danger">
          {error}
        </Notice>
      )}

      <div className="flex flex-col lg:flex-row gap-4 min-h-0 flex-1">
        <div
          ref={scrollRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={cn(
            "relative flex-1 min-w-0 min-h-[28rem] overflow-auto rounded-lg",
            "bg-surface-0 border border-hairline",
            dragging ? "cursor-grabbing" : "cursor-grab",
          )}
        >
          {/* Sized to the scaled drawing so the scrollbars stay truthful, with
              the graph itself scaled inside it — the layout math never has to
              know what the zoom is. */}
          <div
            style={{
              width: layout.totalWidth * zoom,
              height: layout.totalHeight * zoom,
            }}
          >
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: "0 0",
                width: layout.totalWidth,
                height: layout.totalHeight,
              }}
            >
              <TopologyGraph
                layout={layout}
                selectedId={selectedNodeId}
                neighbourIds={neighbourIds}
                onSelect={selectNode}
              />
            </div>
          </div>
        </div>

        {panelOpen && (
          <div className="flex min-h-0 lg:contents">
            <DetailPanel
              device={selectedDevice}
              rack={selectedRack}
              wanLink={selectedWan}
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
              deviceForPort={(portId) =>
                devices.find((d) => d.ports.some((p) => p.id === portId)) ?? null
              }
              onClose={clearSelection}
              onSelectDevice={selectDevice}
            />
          </div>
        )}
      </div>

      {/* Mounted as a direct child of <body>, and only while the print dialog
          is being opened, so the print rules can hide everything beside it. The
          markup is the SVG this component just built, with every label escaped
          on the way in. */}
      {printing &&
        createPortal(
          <div
            className="vr-print-sheet"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: printing }}
          />,
          document.body,
        )}
    </div>
  );
}
