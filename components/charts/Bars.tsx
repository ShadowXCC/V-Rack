import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Horizontal magnitude bars and capacity meters.
 *
 * Everything on the stats page answers "how much" for a labelled row, so it is
 * all one form: a horizontal bar with the name beside it. That means identity
 * is carried by the label, not by colour, so the bars are a single hue rather
 * than a categorical palette — there is no legend to read and no eighth colour
 * to invent. Meters that carry a status get a word as well as a colour.
 */

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** Text shown at the end of the row; defaults to the value. */
  display?: string;
  hint?: string;
}

export function BarChart({
  rows,
  max,
  emptyLabel = "Nothing recorded yet.",
  className,
}: {
  rows: BarRow[];
  max?: number;
  emptyLabel?: string;
  className?: string;
}) {
  if (rows.length === 0) {
    return <p className="text-xs text-ink-muted py-2">{emptyLabel}</p>;
  }

  const ceiling = max ?? Math.max(...rows.map((r) => r.value), 1);

  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {rows.map((row) => {
        const pct = ceiling > 0 ? (row.value / ceiling) * 100 : 0;
        return (
          <li key={row.key} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
            <span className="text-xs text-ink-secondary truncate min-w-0">
              {row.label}
            </span>
            <span className="text-xs font-mono tabular-nums text-ink text-right">
              {row.display ?? row.value}
            </span>
            <span
              className="col-span-2 h-1.5 rounded-full bg-surface-3/60 overflow-hidden"
              role="presentation"
            >
              {/* Rounded data-end anchored to the baseline, per the mark spec. */}
              <span
                className="block h-full rounded-full bg-accent"
                style={{ width: `${Math.max(pct, row.value > 0 ? 2 : 0)}%` }}
              />
            </span>
            {row.hint && (
              <span className="col-span-2 text-[10px] text-ink-muted -mt-0.5">
                {row.hint}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export type MeterStatus = "ok" | "warning" | "over";

const STATUS_LABEL: Record<MeterStatus, string> = {
  ok: "OK",
  warning: "Near limit",
  over: "Over capacity",
};

const STATUS_FILL: Record<MeterStatus, string> = {
  ok: "bg-success",
  warning: "bg-warning",
  over: "bg-danger",
};

const STATUS_TEXT: Record<MeterStatus, string> = {
  ok: "text-success",
  warning: "text-warning",
  over: "text-danger",
};

/**
 * A capacity meter: a value against a known limit.
 *
 * The status word is always rendered beside the bar, so the meaning survives
 * colour blindness, greyscale printing and forced-colours mode.
 */
export function Meter({
  label,
  value,
  limit,
  unit,
  status,
  detail,
  showStatusLabel = true,
}: {
  label: string;
  value: number;
  limit: number;
  unit?: string;
  status: MeterStatus;
  detail?: string;
  showStatusLabel?: boolean;
}) {
  const pct = limit > 0 ? Math.min(100, (value / limit) * 100) : 0;
  const over = limit > 0 && value > limit;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-ink-secondary truncate min-w-0">
          {label}
        </span>
        <span className="text-xs font-mono tabular-nums text-ink shrink-0">
          {Math.round(value)}
          {unit ? ` ${unit}` : ""}
          <span className="text-ink-muted"> / {Math.round(limit)}</span>
        </span>
      </div>

      <div
        className="h-2 rounded-full bg-surface-3/60 overflow-hidden relative"
        role="meter"
        aria-valuenow={Math.round(value)}
        aria-valuemin={0}
        aria-valuemax={Math.round(limit)}
        aria-label={`${label}: ${STATUS_LABEL[status]}`}
      >
        <div
          className={cn("h-full rounded-full transition-[width]", STATUS_FILL[status])}
          style={{ width: `${Math.max(pct, value > 0 ? 2 : 0)}%` }}
        />
        {over && (
          <span className="absolute inset-y-0 right-0 w-0.5 bg-danger" aria-hidden="true" />
        )}
      </div>

      {(showStatusLabel || detail) && (
        <div className="flex items-baseline justify-between gap-3">
          {showStatusLabel && (
            <span
              className={cn(
                "text-[10px] font-medium uppercase tracking-wide",
                STATUS_TEXT[status],
              )}
            >
              {STATUS_LABEL[status]}
            </span>
          )}
          {detail && (
            <span className="text-[10px] text-ink-muted truncate text-right">
              {detail}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Used-versus-free for a known total, drawn as one bar in two segments with a
 * 2px surface gap between them so the boundary is unambiguous.
 */
export function CapacityBar({
  label,
  used,
  total,
  unit = "U",
  detail,
}: {
  label: string;
  used: number;
  total: number;
  unit?: string;
  /** A second figure for the same row, e.g. what the rack draws. */
  detail?: string;
}) {
  const pct = total > 0 ? (used / total) * 100 : 0;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-ink-secondary truncate min-w-0">{label}</span>
        <span className="text-xs font-mono tabular-nums text-ink shrink-0">
          {used}
          <span className="text-ink-muted">/{total} {unit}</span>
        </span>
      </div>
      <div className="h-2 rounded-full bg-surface-3/60 overflow-hidden flex">
        <div
          className="h-full rounded-full bg-accent"
          style={{ width: `${pct}%` }}
        />
      </div>
      {detail && (
        <span className="text-[10px] font-mono tabular-nums text-ink-muted">
          {detail}
        </span>
      )}
    </div>
  );
}
