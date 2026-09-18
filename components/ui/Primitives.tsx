import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Small display primitives shared across the public site and the config tool.
 */

export function Badge({
  children,
  hue,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  /** oklch hue, used for per-device-type colour coding. */
  hue?: number;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
  className?: string;
}) {
  const toneClass = {
    neutral: "bg-surface-2 text-ink-secondary border-hairline",
    accent: "bg-accent/12 text-accent border-accent/30",
    success: "bg-success/12 text-success border-success/30",
    warning: "bg-warning/12 text-warning border-warning/30",
    danger: "bg-danger/12 text-danger border-danger/30",
  }[tone];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none",
        hue === undefined && toneClass,
        className,
      )}
      style={
        hue !== undefined
          ? {
              color: `oklch(0.78 0.11 ${hue})`,
              backgroundColor: `oklch(0.78 0.11 ${hue} / 0.12)`,
              borderColor: `oklch(0.78 0.11 ${hue} / 0.3)`,
            }
          : undefined
      }
    >
      {children}
    </span>
  );
}

export function Led({
  state = "green",
  label,
}: {
  state?: "green" | "amber" | "red" | "blue" | "off";
  label?: string;
}) {
  return (
    <span
      className="vr-led"
      data-state={state === "off" ? undefined : state}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

/**
 * A single headline number. Values use tabular figures so a column of them
 * stays aligned as they change.
 */
export function StatTile({
  label,
  value,
  unit,
  hint,
  tone,
  className,
}: {
  label: string;
  value: string | number;
  unit?: string;
  hint?: string;
  tone?: "default" | "warning" | "danger";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "vr-panel rounded-lg px-3.5 py-3 flex flex-col gap-1 min-w-0",
        className,
      )}
    >
      <div className="text-[11px] uppercase tracking-wide text-ink-muted font-medium">
        {label}
      </div>
      <div className="flex items-baseline gap-1 min-w-0">
        <span
          className={cn(
            "font-mono tabular-nums text-2xl leading-none truncate",
            tone === "warning" && "text-warning",
            tone === "danger" && "text-danger",
          )}
        >
          {value}
        </span>
        {unit && (
          <span className="text-xs text-ink-muted font-medium">{unit}</span>
        )}
      </div>
      {hint && <div className="text-[11px] text-ink-muted truncate">{hint}</div>}
    </div>
  );
}

/** Label/value row used throughout the detail panels. */
export function SpecRow({
  label,
  value,
  mono = true,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 border-b border-hairline/60 last:border-0">
      <dt className="text-xs text-ink-muted shrink-0">{label}</dt>
      <dd
        className={cn(
          "text-xs text-ink text-right min-w-0 break-words",
          mono && "font-mono tabular-nums",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

export function SpecList({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <dl className={cn("min-w-0", className)}>{children}</dl>;
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center gap-2 px-6 py-12 rounded-lg border border-dashed border-hairline",
        className,
      )}
    >
      {icon && <div className="text-ink-muted mb-1">{icon}</div>}
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && (
        <p className="text-xs text-ink-muted max-w-sm leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Panel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("vr-panel rounded-lg", className)}>{children}</div>
  );
}

export function SectionHeading({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("flex items-start justify-between gap-4 mb-4", className)}
    >
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {description && (
          <p className="text-xs text-ink-muted mt-1 leading-relaxed max-w-prose">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="shrink-0 flex gap-2">{actions}</div>}
    </div>
  );
}

/** Inline callout for warnings that are informative rather than blocking. */
export function Notice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "warning" | "danger" | "success";
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    info: "border-accent/30 bg-accent/8 text-ink",
    warning: "border-warning/35 bg-warning/8 text-ink",
    danger: "border-danger/35 bg-danger/8 text-ink",
    success: "border-success/35 bg-success/8 text-ink",
  }[tone];

  return (
    <div className={cn("rounded-md border px-3 py-2.5 text-xs", tones, className)}>
      {title && <p className="font-medium mb-0.5">{title}</p>}
      <div className="text-ink-secondary leading-relaxed">{children}</div>
    </div>
  );
}
