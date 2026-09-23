"use client";

import type { DragSubject } from "@/lib/editor/dragSubject";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";

/**
 * What is being carried, drawn under the cursor.
 *
 * Click-through, so it never becomes the thing the pointer is over — both
 * drags hit-test geometrically and would not be fooled, but the hover states
 * underneath it would be.
 *
 * Written against the three things it actually draws rather than against
 * either editor's drop target, so the rack's units and the surface's gaps
 * never have to be reconciled into one type just to share a chip.
 */
export interface DragChipProps {
  /** Null when there is no gesture, or when the move came from the keyboard. */
  pointer: { x: number; y: number } | null;
  subject: DragSubject;
  /** Whether the pointer is over anything that would take it. */
  hasTarget: boolean;
  valid: boolean;
  /**
   * Whether to show the height badge. Off for a surface: nothing standing on a
   * desk claims a unit, so "1U" there would be a measurement of nothing.
   */
  showHeight?: boolean;
}

export function DragChip({
  pointer,
  subject,
  hasTarget,
  valid,
  showHeight = true,
}: DragChipProps) {
  if (!pointer) return null;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "fixed z-50 pointer-events-none flex items-center gap-1.5 rounded",
        "border px-2 py-1 text-[11px] shadow-panel transition-colors",
        hasTarget && valid
          ? "border-accent bg-surface-1 text-ink"
          : hasTarget
            ? "border-danger bg-surface-1 text-danger"
            : "border-hairline bg-surface-1/90 text-ink-muted",
      )}
      style={{ left: pointer.x + 12, top: pointer.y + 12 }}
    >
      <Icon
        name={iconForDeviceType(subject.typeSlug)}
        size={11}
        className="shrink-0"
      />
      <span className="truncate max-w-40">{subject.name}</span>
      {showHeight && subject.uHeight > 0 && (
        <span className="font-mono text-ink-muted shrink-0">
          {subject.uHeight}U
        </span>
      )}
    </div>
  );
}
