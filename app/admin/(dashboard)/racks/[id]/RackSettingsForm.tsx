"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { deleteRack, saveRack } from "@/lib/actions/lab";
import type { LabRack } from "@/lib/lab/types";
import type { Zone } from "@/db/schema";
import {
  HARDWARE_FOR_HOLE,
  MOUNTING_HARDWARE_LABELS,
  MOUNTING_HOLE_LABELS,
  RACK_FORM_FACTORS_BY_KIND,
  RACK_FRAME_STYLES,
  RACK_FRAME_STYLE_LABELS,
  RACK_KINDS,
  RACK_KIND_LABELS,
  RACK_TOP_FORM_FACTOR,
  rackFormFactor,
  type MountingHardware,
  type MountingHoleType,
  type RackFrameStyle,
} from "@/lib/specs/rackTypes";
import { Button } from "@/components/ui/Button";
import { Field, FieldGroup, Input, Select, Textarea, Toggle } from "@/components/ui/Field";
import { Notice, SectionHeading } from "@/components/ui/Primitives";
import { RackImagePicker } from "@/components/editor/RackImagePicker";
import { useAction } from "@/lib/admin/useAction";

/**
 * Rack properties.
 *
 * Changing the form factor fills in that type's real dimensions and restricts
 * the mounting hardware to what physically fits — you cannot put cage nuts in a
 * round-hole rack, so the option is not offered.
 */
export function RackSettingsForm({
  rack,
  zones,
}: {
  rack: LabRack | null;
  zones: Zone[];
}) {
  const router = useRouter();
  const { pending, error, fieldError, run } = useAction();
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const [draft, setDraft] = React.useState(() => ({
    name: rack?.name ?? "",
    vendor: rack?.vendor ?? "",
    model: rack?.model ?? "",
    formFactor: rack?.formFactor ?? "19in",
    uHeight: rack?.uHeight ?? 42,
    uNumbering: rack?.uNumbering ?? ("bottom-up" as const),
    holeType: rack?.holeType ?? ("square" as MountingHoleType),
    mountingHardware: rack?.mountingHardware ?? ("cagenut" as MountingHardware),
    widthMm: rack?.widthMm ?? null,
    depthMm: rack?.depthMm ?? null,
    frameStyle: rack?.frameStyle ?? (null as RackFrameStyle | null),
    purposeMarkdown: rack?.purposeMarkdown ?? "",
    priceCents: rack?.priceCents ?? null,
    // A date input speaks `YYYY-MM-DD`, not Date.
    purchasedAt: rack?.purchasedAt?.toISOString().slice(0, 10) ?? null,
    zoneId: rack?.zoneId ?? null,
    sitsOnRackId: rack?.sitsOnRackId ?? null,
    imageId: rack?.imageId ?? null,
    isPublic: rack?.isPublic ?? true,
  }));

  const form = rackFormFactor(draft.formFactor);
  const allowedHardware = HARDWARE_FOR_HOLE[draft.holeType];
  // A rack's lid is part of the rack, so it has no make or price of its own.
  const isLid = draft.formFactor === RACK_TOP_FORM_FACTOR;

  function set<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function changeFormFactor(slug: string) {
    const next = rackFormFactor(slug);
    setDraft((current) => ({
      ...current,
      formFactor: slug,
      uHeight: next.defaultUHeight,
      // The width has to move too: `geometry.ts` prefers this override to the
      // form factor's own figure, so keeping a 600mm width on a rack that just
      // became a 10" one would draw it at twice its size.
      widthMm: next.outerWidthMm,
      depthMm: next.defaultDepthMm,
      holeType: next.supportsHoleTypes[0] ?? current.holeType,
      mountingHardware:
        HARDWARE_FOR_HOLE[next.supportsHoleTypes[0] ?? "square"][0] ?? "none",
    }));
  }

  function submit() {
    run(
      () => saveRack({ ...draft, id: rack?.id }),
      (data) => router.push(`/admin/racks/${data.id}`),
    );
  }

  function remove() {
    if (!rack) return;
    run(
      () => deleteRack({ id: rack.id }),
      () => router.push("/admin/racks"),
    );
  }

  return (
    <div className="max-w-2xl">
      <SectionHeading
        title={rack ? "Rack settings" : "New rack"}
        description={
          rack
            ? "Physical properties of this rack."
            : "A rack does not have to be a rack — pick the shape that matches what you actually have."
        }
      />

      {error && (
        <Notice tone="danger" className="mb-4">
          {error}
        </Notice>
      )}

      <div className="flex flex-col gap-6">
        <FieldGroup title="Basics">
          <Field
            label="Name"
            htmlFor="r-name"
            required
            error={fieldError("name")}
          >
            <Input
              id="r-name"
              value={draft.name}
              placeholder="Main rack"
              onChange={(e) => set("name", e.target.value)}
            />
          </Field>

          <Field
            label="Form factor"
            htmlFor="r-form"
            hint={form.description}
          >
            <Select
              id="r-form"
              value={draft.formFactor}
              onChange={(e) => changeFormFactor(e.target.value)}
            >
              {/* Racks first, then places that hold gear without being one.
                  The difference decides whether anything in here has a
                  mounting and a unit at all, so it is worth the heading. */}
              {RACK_KINDS.map((kind) => (
                <optgroup key={kind} label={RACK_KIND_LABELS[kind]}>
                  {RACK_FORM_FACTORS_BY_KIND[kind]
                    // A rack's lid is made from the rack page, where there is
                    // a rack for it to sit on. On its own it means nothing.
                    .filter(
                      (f) =>
                        f.slug !== RACK_TOP_FORM_FACTOR ||
                        draft.formFactor === RACK_TOP_FORM_FACTOR,
                    )
                    .map((f) => (
                      <option key={f.slug} value={f.slug}>
                        {f.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </Select>
          </Field>

          {zones.length > 0 && (
            <Field label="Zone" htmlFor="r-zone" hint="Where in the building it is.">
              <Select
                id="r-zone"
                value={draft.zoneId ?? ""}
                onChange={(e) => set("zoneId", e.target.value || null)}
              >
                <option value="">Unassigned</option>
                {zones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </FieldGroup>

        {!isLid && (
          <FieldGroup title="Make and model">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vendor" htmlFor="r-vendor" error={fieldError("vendor")}>
                <Input
                  id="r-vendor"
                  value={draft.vendor}
                  placeholder="StarTech"
                  onChange={(e) => set("vendor", e.target.value)}
                />
              </Field>
              <Field label="Model" htmlFor="r-model" error={fieldError("model")}>
                <Input
                  id="r-model"
                  value={draft.model}
                  placeholder="4POSTRACK25U"
                  onChange={(e) => set("model", e.target.value)}
                />
              </Field>
            </div>
            {form.kind === "rack" && (
              <Field label="Frame style" htmlFor="r-frame">
                <Select
                  id="r-frame"
                  value={draft.frameStyle ?? ""}
                  onChange={(e) =>
                    set("frameStyle", (e.target.value || null) as RackFrameStyle | null)
                  }
                >
                  <option value="">Not set</option>
                  {RACK_FRAME_STYLES.map((style) => (
                    <option key={style} value={style}>
                      {RACK_FRAME_STYLE_LABELS[style]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </FieldGroup>
        )}

        {form.kind === "rack" && (
          <FieldGroup
            title="Mounting"
            description="Drawn on the rails, so the rack looks like the one in your room."
          >
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Height in units"
                htmlFor="r-u"
                error={fieldError("uHeight")}
              >
                <Input
                  id="r-u"
                  type="number"
                  min={1}
                  max={100}
                  mono
                  value={draft.uHeight}
                  onChange={(e) => set("uHeight", Number(e.target.value))}
                />
              </Field>
              <Field label="Numbering" htmlFor="r-num">
                <Select
                  id="r-num"
                  value={draft.uNumbering}
                  onChange={(e) =>
                    set("uNumbering", e.target.value as "bottom-up" | "top-down")
                  }
                >
                  <option value="bottom-up">U1 at the bottom</option>
                  <option value="top-down">U1 at the top</option>
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Hole type" htmlFor="r-hole">
                <Select
                  id="r-hole"
                  value={draft.holeType}
                  onChange={(e) => {
                    const holeType = e.target.value as MountingHoleType;
                    setDraft((current) => ({
                      ...current,
                      holeType,
                      // Keep the hardware physically possible for the holes.
                      mountingHardware: HARDWARE_FOR_HOLE[holeType].includes(
                        current.mountingHardware,
                      )
                        ? current.mountingHardware
                        : (HARDWARE_FOR_HOLE[holeType][0] ?? "none"),
                    }));
                  }}
                >
                  {(form.supportsHoleTypes.length
                    ? form.supportsHoleTypes
                    : (["square", "round", "threaded"] as MountingHoleType[])
                  ).map((hole) => (
                    <option key={hole} value={hole}>
                      {MOUNTING_HOLE_LABELS[hole]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Hardware"
                htmlFor="r-hw"
                hint="Only what fits these holes."
              >
                <Select
                  id="r-hw"
                  value={draft.mountingHardware}
                  onChange={(e) =>
                    set("mountingHardware", e.target.value as MountingHardware)
                  }
                >
                  {allowedHardware.map((hardware) => (
                    <option key={hardware} value={hardware}>
                      {MOUNTING_HARDWARE_LABELS[hardware]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </FieldGroup>
        )}

        <FieldGroup title="Dimensions">
          <div className="grid grid-cols-2 gap-3">
            <Field
              label="Width (mm)"
              htmlFor="r-w"
              hint="Leave blank for the standard width."
              error={fieldError("widthMm")}
            >
              <Input
                id="r-w"
                type="number"
                mono
                value={draft.widthMm ?? ""}
                onChange={(e) =>
                  set("widthMm", e.target.value === "" ? null : Number(e.target.value))
                }
              />
            </Field>
            <Field
              label="Depth (mm)"
              htmlFor="r-d"
              error={fieldError("depthMm")}
            >
              <Input
                id="r-d"
                type="number"
                mono
                value={draft.depthMm ?? ""}
                onChange={(e) =>
                  set("depthMm", e.target.value === "" ? null : Number(e.target.value))
                }
              />
            </Field>
          </div>
        </FieldGroup>

        {!isLid && (
          <FieldGroup
            title="Ownership"
            description="Hidden from visitors by default. Prices add to the lab's total on the statistics page."
          >
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Price"
                htmlFor="r-price"
                hint="In cents, so 129900 is 1,299.00."
                error={fieldError("priceCents")}
              >
                <Input
                  id="r-price"
                  type="number"
                  min={0}
                  mono
                  value={draft.priceCents ?? ""}
                  onChange={(e) =>
                    set(
                      "priceCents",
                      e.target.value === "" ? null : Number(e.target.value),
                    )
                  }
                />
              </Field>
              <Field label="Bought" htmlFor="r-bought">
                <Input
                  id="r-bought"
                  type="date"
                  mono
                  value={draft.purchasedAt ?? ""}
                  onChange={(e) => set("purchasedAt", e.target.value || null)}
                />
              </Field>
            </div>
          </FieldGroup>
        )}

        <FieldGroup
          title="Purpose"
          description="Shown when someone clicks the rack's title on the public page. Markdown."
        >
          <Field label="What this rack is for" htmlFor="r-purpose">
            <Textarea
              id="r-purpose"
              rows={5}
              value={draft.purposeMarkdown}
              onChange={(e) => set("purposeMarkdown", e.target.value)}
            />
          </Field>
          <Field label="Photograph" htmlFor="r-image" hint="Optional.">
            <RackImagePicker
              value={draft.imageId}
              onChange={(imageId) => set("imageId", imageId)}
            />
          </Field>
          <Toggle
            checked={draft.isPublic}
            onChange={(value) => set("isPublic", value)}
            label="Show on the public site"
            hint="Hiding a rack hides everything in it."
          />
        </FieldGroup>

        <div className="flex items-center gap-2 pt-2">
          {rack &&
            (confirmDelete ? (
              <>
                <span className="text-xs text-danger flex-1">
                  Delete this rack and everything in it?
                </span>
                <Button size="sm" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
                <Button size="sm" variant="danger" onClick={remove}>
                  Delete
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setConfirmDelete(true)}
              >
                Delete rack
              </Button>
            ))}
          {!confirmDelete && (
            <>
              <span className="flex-1" />
              <Button
                variant="primary"
                onClick={submit}
                disabled={pending || !draft.name.trim()}
              >
                {pending ? "Saving…" : rack ? "Save rack" : "Create rack"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
