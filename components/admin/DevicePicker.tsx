"use client";

import * as React from "react";
import type { LabDevice } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";

/**
 * The "which device are we talking about" list, down the side of an editor.
 *
 * Each page filters the devices it offers and counts something different on
 * the right — free ports on one, installed software on the other — so the
 * metric is a slot rather than a prop.
 */

export interface DevicePickerProps {
  devices: LabDevice[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Trailing metric for a row. */
  meta?: (device: LabDevice) => React.ReactNode;
  label: string;
}

export function DevicePicker({
  devices,
  selectedId,
  onSelect,
  meta,
  label,
}: DevicePickerProps) {
  return (
    <aside className="rounded-lg border border-hairline bg-surface-1 p-2 max-h-[40rem] overflow-y-auto">
      <ul className="flex flex-col gap-0.5" aria-label={label}>
        {devices.map((device) => (
          <li key={device.id}>
            <button
              type="button"
              onClick={() => onSelect(device.id)}
              className={cn(
                "w-full flex items-center gap-2 rounded px-2 py-1.5 text-left transition-colors",
                selectedId === device.id
                  ? "bg-accent/12 text-accent"
                  : "text-ink-secondary hover:bg-surface-2",
              )}
            >
              <Icon
                name={iconForDeviceType(device.typeSlug)}
                size={12}
                className="shrink-0"
              />
              <span className="text-xs truncate flex-1">{device.name}</span>
              {meta?.(device)}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
