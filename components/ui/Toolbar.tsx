"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/Icon";

/**
 * The small controls that sit above a canvas.
 *
 * Both the floor and the network map need the same icon button and the same
 * on/off pill, and a second copy would drift the moment one of them grew a
 * hover state the other did not.
 */

export function ToolButton({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: React.ComponentProps<typeof Icon>["name"];
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        "h-8 w-8 flex items-center justify-center bg-surface-1 text-ink-secondary transition-colors",
        "hover:bg-surface-2 hover:text-ink disabled:opacity-40 disabled:pointer-events-none",
      )}
    >
      <Icon name={icon} size={14} />
    </button>
  );
}

export function ToolToggle({
  label,
  icon,
  active,
  onClick,
  title,
}: {
  label: string;
  icon: React.ComponentProps<typeof Icon>["name"];
  active: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={cn(
        "h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-xs transition-colors",
        active
          ? "border-accent/50 bg-accent/12 text-accent"
          : "border-hairline bg-surface-1 text-ink-secondary hover:bg-surface-2",
      )}
    >
      <Icon name={icon} size={13} />
      {label}
    </button>
  );
}

/** A labelled action in a segmented group — used for the export formats. */
export function ToolAction({
  label,
  icon,
  onClick,
  disabled,
  title,
}: {
  label: string;
  icon?: React.ComponentProps<typeof Icon>["name"];
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      className={cn(
        "h-8 px-2.5 inline-flex items-center gap-1.5 bg-surface-1 text-xs text-ink-secondary transition-colors",
        "hover:bg-surface-2 hover:text-ink disabled:opacity-40 disabled:pointer-events-none",
      )}
    >
      {icon && <Icon name={icon} size={13} />}
      {label}
    </button>
  );
}
