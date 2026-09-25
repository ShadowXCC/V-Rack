"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { reorderRacks } from "@/lib/actions/lab";
import { reorderIds } from "@/lib/editor/slotIndex";
import { useListDrag } from "@/lib/editor/useListDrag";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Badge, Notice } from "@/components/ui/Primitives";
import { TabBar } from "@/components/ui/Tabs";

/**
 * The order the floor stands in.
 *
 * Every container carried a position from the day it was created and nothing
 * could ever change it, so the floor read as creation order — which is a fact
 * about the database rather than anything about the room. This is where that
 * order becomes something chosen.
 *
 * It is deliberately one list rather than one per kind. The floor draws racks,
 * locations and the cloud side by side in a single row, so splitting them here
 * would let you arrange something the viewer does not render — the editor and
 * the viewer read one column, the same way a surface's contents already do.
 */

/** A row in the sequence: a container, or the bucket of loose devices. */
export interface ArrangeRow {
  id: string;
  name: string;
  /** The form factor's label, or what the loose bucket is instead. */
  detail: string;
  deviceCount: number;
  icon: IconName;
}

export interface FloorArrangerProps {
  rows: ArrangeRow[];
  /** The index's ordinary cards, rendered on the server and shown as-is. */
  browse: React.ReactNode;
}

export function FloorArranger({ rows, browse }: FloorArrangerProps) {
  const router = useRouter();

  const [arranging, setArranging] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  const listRef = React.useRef<HTMLElement>(null);

  const items = React.useMemo(
    () => rows.map((row) => ({ id: row.id, name: row.name })),
    [rows],
  );

  function handleDrop(id: string, gap: number) {
    setError(null);
    startTransition(async () => {
      const result = await reorderRacks({
        ids: reorderIds(
          rows.map((row) => row.id),
          id,
          gap,
        ),
      });
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  const { drag, beginDrag, keyHandler, announcement } = useListDrag({
    items,
    containerRef: listRef,
    onDrop: handleDrop,
    disabled: pending,
  });

  return (
    <div className="flex flex-col gap-3">
      <TabBar
        tabs={[
          ["browse", "Browse"],
          ["arrange", "Arrange"],
        ]}
        value={arranging ? "arrange" : "browse"}
        onChange={(value) => setArranging(value === "arrange")}
        label="Racks view"
      />

      {/* Hidden rather than unmounted: the cards are server-rendered markup and
          throwing them away would cost a round trip to come back to them. */}
      <div className={cn(arranging && "hidden")}>{browse}</div>

      {arranging && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-muted">
            This is the order the floor draws. Drag a row, or use the arrow
            keys.
          </p>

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

          {rows.length < 2 ? (
            <Notice tone="info">
              Only one thing on the floor — nothing to order yet.
            </Notice>
          ) : (
            <ul
              ref={(element) => {
                listRef.current = element;
              }}
              className="flex flex-col gap-1 max-w-xl"
            >
              {rows.map((row, index) => (
                <li key={row.id} data-tile-id={row.id}>
                  {/* Never `disabled` while a save is in flight: the row would
                      lose focus mid-commit and the keyboard path would end on
                      nothing. `useListDrag` is told about `pending` instead and
                      simply ignores the gesture. */}
                  <button
                    type="button"
                    data-arrange-id={row.id}
                    onPointerDown={(event) =>
                      beginDrag({ id: row.id, name: row.name }, event)
                    }
                    onKeyDown={keyHandler({ id: row.id, name: row.name })}
                    aria-label={
                      `${row.name}, ${row.detail}, position ${index + 1} of ` +
                      `${rows.length}. Arrow keys move it, Enter places it.`
                    }
                    className={cn(
                      "w-full flex items-center gap-2 rounded-md border border-hairline",
                      "bg-surface-1 px-3 py-2 text-left transition-colors touch-none",
                      "cursor-grab active:cursor-grabbing",
                      "hover:border-accent/50 focus:outline-none focus:ring-2 focus:ring-accent",
                      drag?.item.id === row.id && "opacity-40",
                    )}
                  >
                    <Icon
                      name="drag"
                      size={12}
                      className="text-ink-muted/60 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[10px] text-ink-muted w-5 shrink-0">
                      {index + 1}
                    </span>
                    <Icon
                      name={row.icon}
                      size={13}
                      className="text-ink-muted shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-sm text-ink truncate">{row.name}</span>
                    <span className="text-[11px] text-ink-muted truncate">
                      {row.detail}
                    </span>
                    <span className="ml-auto shrink-0">
                      <Badge>
                        {row.deviceCount}{" "}
                        {row.deviceCount === 1 ? "device" : "devices"}
                      </Badge>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[11px] text-ink-muted">
            A rack top follows the rack it sits on. Dragging needs a mouse.
          </p>

          {/* Absolutely positioned rather than inserted into the flow: a real
              element in the gap would move the rows it is measured against. */}
          {drag?.caret && (
            <div
              aria-hidden="true"
              className="fixed rounded-full bg-accent pointer-events-none z-40"
              style={drag.caret}
            />
          )}

          {drag?.pointer && (
            <div
              aria-hidden="true"
              className={cn(
                "fixed z-50 pointer-events-none flex items-center gap-1.5 rounded",
                "border px-2 py-1 text-[11px] shadow-panel",
                drag.index != null
                  ? "border-accent bg-surface-1 text-ink"
                  : "border-hairline bg-surface-1/90 text-ink-muted",
              )}
              style={{ left: drag.pointer.x + 12, top: drag.pointer.y + 12 }}
            >
              <Icon name="rack" size={11} className="shrink-0" />
              <span className="truncate max-w-40">{drag.item.name}</span>
            </div>
          )}

          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
        </div>
      )}
    </div>
  );
}
