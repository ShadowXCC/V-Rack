"use client";

import * as React from "react";
import {
  CABLE_TYPE_DEFS,
  DEFAULT_TYPE,
  cableCategory,
  detailsFor,
  isCableType,
  type CableCategory,
  type CableDetails,
  type CableType,
  type DetailFieldDef,
} from "@/lib/specs/cabling";
import type { LabCable } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";

/**
 * Everything written about a cable, apart from where its ends are.
 *
 * One form for a new run and a correction alike, so the editor's armed cable
 * and a row being edited on a category page cannot drift apart. It only draws
 * fields; whoever holds the draft decides when it is saved.
 */

export interface CableDraft {
  medium: CableType;
  details: CableDetails;
  negotiatedSpeedMbps: number | null;
  lengthCm: number | null;
  /** "" for none, in which case the drawing uses the type's colour. */
  colorHex: string;
  label: string;
  notes: string;
  isPublic: boolean;
}

export function blankDraft(category: CableCategory): CableDraft {
  return {
    medium: DEFAULT_TYPE[category],
    details: {},
    negotiatedSpeedMbps: null,
    lengthCm: null,
    colorHex: "",
    label: "",
    notes: "",
    isPublic: true,
  };
}

export function draftFromCable(cable: LabCable): CableDraft {
  return {
    medium: isCableType(cable.medium) ? cable.medium : "other",
    details: cable.details ?? {},
    negotiatedSpeedMbps: cable.negotiatedSpeedMbps,
    lengthCm: cable.lengthCm,
    colorHex: cable.colorHex ?? "",
    label: cable.label,
    notes: cable.notes,
    isPublic: cable.isPublic,
  };
}

/** The draft as `saveCable` takes it, minus the ends. */
export function draftPayload(draft: CableDraft) {
  return {
    medium: draft.medium,
    details: detailsFor(draft.medium, draft.details),
    negotiatedSpeedMbps:
      cableCategory(draft.medium) === "network" ? draft.negotiatedSpeedMbps : null,
    lengthCm: draft.lengthCm,
    colorHex: draft.colorHex || null,
    label: draft.label,
    notes: draft.notes,
    isPublic: draft.isPublic,
  };
}

const numberOrNull = (value: string) => (value === "" ? null : Number(value));

export function CableForm({
  value,
  onChange,
  types,
  idPrefix,
  narrow = false,
}: {
  value: CableDraft;
  onChange: (next: CableDraft) => void;
  /** The types on offer: a category's, or those that fit a cable's two ends. */
  types: readonly CableType[];
  /** Keeps ids unique when two forms share a page. */
  idPrefix: string;
  /** One column, for the editor's side panel. */
  narrow?: boolean;
}) {
  const type = CABLE_TYPE_DEFS[value.medium];
  const set = (patch: Partial<CableDraft>) => onChange({ ...value, ...patch });
  const id = (name: string) => `${idPrefix}-${name}`;
  const grid = narrow ? "grid grid-cols-2 gap-3" : "grid sm:grid-cols-3 gap-3";

  return (
    <div className="flex flex-col gap-3">
      <div className={grid}>
        <Field label="Cable type" htmlFor={id("type")} className={narrow ? "col-span-2" : undefined}>
          <Select
            id={id("type")}
            value={value.medium}
            onChange={(e) => set({ medium: e.target.value as CableType })}
          >
            {/* The current type stays listed even if it no longer fits, so
                the select never silently shows something else. */}
            {(types.includes(value.medium) ? types : [value.medium, ...types]).map((t) => (
              <option key={t} value={t}>
                {CABLE_TYPE_DEFS[t].label}
              </option>
            ))}
          </Select>
        </Field>

        {type.fields.map((field) => (
          <DetailInput
            key={field.key}
            field={field}
            id={id(field.key)}
            value={value.details[field.key]}
            onChange={(next) => set({ details: { ...value.details, [field.key]: next } })}
          />
        ))}

        {type.category === "network" && (
          <Field label="Link speed (Mbps)" htmlFor={id("speed")}>
            <Input
              id={id("speed")}
              type="number"
              mono
              min={1}
              value={value.negotiatedSpeedMbps ?? ""}
              onChange={(e) => set({ negotiatedSpeedMbps: numberOrNull(e.target.value) })}
            />
          </Field>
        )}

        <Field label="Length (cm)" htmlFor={id("len")}>
          <Input
            id={id("len")}
            type="number"
            mono
            min={1}
            value={value.lengthCm ?? ""}
            onChange={(e) => set({ lengthCm: numberOrNull(e.target.value) })}
          />
        </Field>
      </div>

      <div className={narrow ? "grid grid-cols-2 gap-3" : "grid sm:grid-cols-2 gap-3"}>
        <Field label="Label" htmlFor={id("label")} hint={narrow ? undefined : "What is written on it."}>
          <Input
            id={id("label")}
            value={value.label}
            onChange={(e) => set({ label: e.target.value })}
          />
        </Field>
        <Field label="Colour" htmlFor={id("color")}>
          <div className="flex items-center gap-2">
            <input
              id={id("color")}
              type="color"
              value={value.colorHex || "#888888"}
              onChange={(e) => set({ colorHex: e.target.value })}
              className="h-9 w-12 rounded border border-hairline bg-surface-2"
            />
            {value.colorHex && (
              <Button size="sm" onClick={() => set({ colorHex: "" })}>
                Clear
              </Button>
            )}
          </div>
        </Field>
      </div>

      <Field label="Notes" htmlFor={id("notes")}>
        <Input
          id={id("notes")}
          value={value.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />
      </Field>

      <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
        <input
          type="checkbox"
          checked={value.isPublic}
          onChange={(e) => set({ isPublic: e.target.checked })}
        />
        Show on the public site
      </label>
    </div>
  );
}

function DetailInput({
  field,
  id,
  value,
  onChange,
}: {
  field: DetailFieldDef;
  id: string;
  value: string | number | undefined;
  onChange: (next: string | number | undefined) => void;
}) {
  if (!field.options) {
    return (
      <Field label={field.unit ? `${field.label} (${field.unit})` : field.label} htmlFor={id}>
        <Input
          id={id}
          type="number"
          mono
          min={1}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
        />
      </Field>
    );
  }
  return (
    <Field label={field.label} htmlFor={id}>
      <Select
        id={id}
        value={value === undefined ? "" : String(value)}
        onChange={(e) => onChange(e.target.value || undefined)}
        className={cn(value === undefined && "text-ink-muted")}
      >
        <option value="">—</option>
        {field.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
