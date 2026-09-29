"use client";

import * as React from "react";
import {
  DEVICE_TYPES,
  HOSTING,
  MOUNT_STYLE_LABELS,
  SELECTABLE_MOUNT_STYLES,
  WIDTH_FRACTIONS,
  WIDTH_FRACTION_LABELS,
  asWidthFraction,
  belongsIn,
  deviceType,
  hostingOf,
  type MountStyle,
  type WidthFraction,
} from "@/lib/specs/deviceTypes";
import {
  MOUNT_WIDTHS,
  MOUNT_WIDTH_LABELS,
  asMountWidth,
  fitsRackWidth,
  rackMountWidth,
  type MountWidth,
} from "@/lib/specs/mountWidth";
import { checkAttachment } from "@/lib/editor/occupancy";
import { rackFormFactor } from "@/lib/specs/rackTypes";
import { emptySpecs, type DeviceSpecs } from "@/lib/specs/schemas";
import type { LabDevice, LabRack } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Field, FieldGroup, Input, Select, Textarea, Toggle } from "@/components/ui/Field";
import { Icon, iconForDeviceType } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";
import { TabBar } from "@/components/ui/Tabs";
import { RackImagePicker } from "./RackImagePicker";
import { SpecsForm } from "./SpecsForm";

/**
 * The device form.
 *
 * Grouped the way someone thinks about a machine rather than the way the table
 * is laid out: what it is and where it sits, then what it is made of, then what
 * it is plugged into, then what runs on it.
 */

export interface DeviceDraft {
  id?: string;
  rackId: string | null;
  parentDeviceId: string | null;
  catalogModelId: string | null;
  typeSlug: string;
  name: string;
  vendor: string;
  model: string;
  mountStyle: MountStyle;
  uStart: number | null;
  uHeight: number;
  face: "front" | "rear" | "both";
  widthFraction: WidthFraction;
  mountWidth: MountWidth;
  powerIdleW: number | null;
  powerMaxW: number | null;
  hostname: string;
  primaryIp: string;
  macAddress: string;
  managementUrl: string;
  serialNumber: string;
  assetTag: string;
  firmwareVersion: string;
  priceCents: number | null;
  /** `YYYY-MM-DD`, as a date input gives them. */
  purchasedAt: string | null;
  warrantyUntil: string | null;
  imageId: string | null;
  status: "active" | "standby" | "offline" | "retired" | "planned";
  specs: DeviceSpecs;
  notesMarkdown: string;
  privateNotes: string;
  isPublic: boolean;
}

/** A stored timestamp as the `YYYY-MM-DD` a date input expects. */
function asDateInput(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export function draftFromDevice(device: LabDevice): DeviceDraft {
  return {
    id: device.id,
    rackId: device.rackId,
    parentDeviceId: device.parentDeviceId,
    catalogModelId: device.catalogModelId,
    typeSlug: device.typeSlug,
    name: device.name,
    vendor: device.vendor,
    model: device.model,
    mountStyle: device.mountStyle as MountStyle,
    uStart: device.uStart,
    uHeight: device.uHeight,
    face: device.face,
    widthFraction: asWidthFraction(device.widthFraction),
    mountWidth: asMountWidth(device.mountWidth),
    powerIdleW: device.powerIdleW,
    powerMaxW: device.powerMaxW,
    hostname: device.hostname,
    primaryIp: device.primaryIp,
    macAddress: device.macAddress,
    managementUrl: device.managementUrl,
    serialNumber: device.serialNumber,
    assetTag: device.assetTag,
    firmwareVersion: device.firmwareVersion,
    priceCents: device.priceCents,
    purchasedAt: asDateInput(device.purchasedAt),
    warrantyUntil: asDateInput(device.warrantyUntil),
    imageId: device.imageId,
    status: device.status,
    specs: device.specs,
    notesMarkdown: device.notesMarkdown,
    privateNotes: device.privateNotes,
    isPublic: device.isPublic,
  };
}

/** The fields that only mean something on a device with a network identity. */
const ADDRESS_FIELDS = [
  "hostname",
  "primaryIp",
  "macAddress",
  "firmwareVersion",
  "managementUrl",
] as const satisfies readonly (keyof DeviceDraft)[];

const NO_ADDRESS = Object.fromEntries(
  ADDRESS_FIELDS.map((key) => [key, ""]),
) as Pick<DeviceDraft, (typeof ADDRESS_FIELDS)[number]>;

type Tab = "details" | "specs" | "ports" | "software";

export interface DeviceInspectorProps {
  device: LabDevice;
  rack: LabRack | null;
  /** Every device that can carry another — shelves, and boards that take HATs. */
  hosts: LabDevice[];
  /** Every device in the rack, for working out what would make a loop. */
  allDevices: LabDevice[];
  saving: boolean;
  error: string | null;
  /** Per-field messages from the last failed save. */
  fieldError?: (name: string) => string[] | undefined;
  /** Every path the last failed save objected to, for flagging tabs. */
  errorPaths?: readonly string[];
  onSave: (draft: DeviceDraft) => void;
  onDelete: () => void;
  onClose: () => void;
  onSelectDevice: (deviceId: string) => void;
  onAddTo: (deviceId: string) => void;
  /** Takes this device off whatever is carrying it, without saving the draft. */
  onDetach: (deviceId: string) => void;
  onEditPorts: () => void;
  onEditSoftware: () => void;
}

export function DeviceInspector({
  device,
  rack,
  hosts,
  allDevices,
  saving,
  error,
  fieldError,
  errorPaths,
  onSave,
  onDelete,
  onClose,
  onSelectDevice,
  onAddTo,
  onDetach,
  onEditPorts,
  onEditSoftware,
}: DeviceInspectorProps) {
  // The parent mounts this with key={device.id}, so selecting a different
  // device gives a fresh component and a fresh draft. That is cheaper and far
  // less error-prone than syncing props into state in an effect, and it means
  // half-typed edits can never leak from one machine to the next.
  const [draft, setDraft] = React.useState<DeviceDraft>(() =>
    draftFromDevice(device),
  );
  const [tab, setTab] = React.useState<Tab>("details");
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const type = deviceType(draft.typeSlug);
  // Null in a location, which has no rails and therefore no width to be
  // wrong about — every option stays offered there.
  const rackWidth = rack ? rackMountWidth(rack.formFactor) : null;

  const set = <K extends keyof DeviceDraft>(key: K, value: DeviceDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  // Hosts that would make a loop, or a stack deeper than anything can draw,
  // are never offered. The same rule runs again on the server, because the
  // request is not obliged to have come from this form.
  const offerableHosts = React.useMemo(
    () =>
      hosts.filter(
        (host) => checkAttachment({ id: device.id }, host.id, allDevices).ok,
      ),
    [hosts, allDevices, device.id],
  );

  // "Sitting on a shelf" or "Mounted on", depending on what is actually on
  // offer. With both kinds available the neutral wording is the honest one.
  const hostWording = React.useMemo(() => {
    const styles = new Set(
      offerableHosts.map((host) => deviceType(host.typeSlug).hosting),
    );
    if (styles.size === 1 && styles.has("shelf")) return HOSTING.shelf;
    if (styles.size === 1 && styles.has("attached")) return HOSTING.attached;
    return {
      fieldLabel: "Carried by",
      emptyOption: "Not carried by anything",
      hint: "A device on a shelf fills the shelf's space; a board bolted on shares its host's.",
    };
  }, [offerableHosts]);

  const hostName = device.parentDeviceId
    ? (allDevices.find((d) => d.id === device.parentDeviceId)?.name ?? null)
    : null;

  const dirty = React.useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(draftFromDevice(device)),
    [draft, device],
  );

  /**
   * Which tabs this device actually has.
   *
   * A blanking panel has nothing to plug in and nothing to run, so offering
   * the tabs invites someone to document hardware that does not exist. They
   * stay if there is already something recorded, though — hiding a tab over
   * data that other views still draw would strand it somewhere unreachable.
   */
  const tabs = React.useMemo(() => {
    const t = deviceType(draft.typeSlug);
    const list: [Tab, string][] = [
      ["details", "Details"],
      ["specs", "Specs"],
    ];
    if (t.hasPorts || device.ports.length > 0) list.push(["ports", "Ports"]);
    if (t.hasSoftware || device.workloads.length > 0) {
      list.push(["software", "Software"]);
    }
    return list;
  }, [draft.typeSlug, device.ports.length, device.workloads.length]);

  // Changing the type can take the open tab away with it. Derived rather than
  // corrected after the fact, so there is never a render showing a tab that is
  // no longer on offer.
  const activeTab = tabs.some(([value]) => value === tab) ? tab : "details";

  // Which tabs the last failed save found a problem on. Everything the Save
  // button sends is on Details or Specs; ports and software have editors of
  // their own, so this form never has anything to flag on those two.
  const flaggedTabs = React.useMemo(() => {
    const paths = errorPaths ?? [];
    const onSpecs = (path: string) => path === "specs" || path.startsWith("specs.");
    const flagged: Tab[] = [];
    if (paths.some((path) => !onSpecs(path))) flagged.push("details");
    if (paths.some(onSpecs)) flagged.push("specs");
    return flagged;
  }, [errorPaths]);

  // The same messages as the Details fields get, relative to `specs`.
  const specErrorPaths = React.useMemo(
    () =>
      (errorPaths ?? [])
        .filter((path) => path.startsWith("specs."))
        .map((path) => path.slice("specs.".length)),
    [errorPaths],
  );
  const specFieldError = React.useCallback(
    (path: string) => fieldError?.(`specs.${path}`),
    [fieldError],
  );

  const rackKind = rack ? rackFormFactor(rack.formFactor).kind : null;
  const inRack = rackKind === "rack";
  // Standing on something else, so its height is clearance rather than chassis.
  const carried = draft.parentDeviceId != null;

  // What the type can have, plus anything already recorded — the same rule as
  // `tabs`, for the same reason: a hidden value would be stranded.
  const showPower =
    type.drawsPower || draft.powerIdleW != null || draft.powerMaxW != null;
  const showAddress = (key: (typeof ADDRESS_FIELDS)[number]) =>
    type.addressable || draft[key] !== "";

  return (
    <div className="flex flex-col min-h-0 h-full">
      <header className="flex items-start gap-2 px-4 py-3 border-b border-hairline shrink-0">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink truncate">
            {draft.name || "Untitled device"}
          </h2>
          <p className="text-[11px] text-ink-muted truncate">{type.label}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-ink-muted hover:text-ink hover:bg-surface-2"
        >
          <Icon name="close" size={16} />
        </button>
      </header>

      {/* Selected is the derived tab, but the setter is the raw one: correcting
          the state would fight the fallback above rather than ride on it. */}
      <TabBar
        tabs={tabs}
        value={activeTab}
        onChange={setTab}
        flagged={flaggedTabs}
        className="shrink-0 overflow-x-auto"
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 flex flex-col gap-5">
        {error && <Notice tone="danger">{error}</Notice>}

        {activeTab === "details" && (
          <>
            <FieldGroup title="Identity">
              <Field
                label="Name"
                htmlFor="d-name"
                required
                error={fieldError?.("name")}
              >
                <Input
                  id="d-name"
                  value={draft.name}
                  onChange={(e) => set("name", e.target.value)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Vendor"
                  htmlFor="d-vendor"
                  error={fieldError?.("vendor")}
                >
                  <Input
                    id="d-vendor"
                    value={draft.vendor}
                    onChange={(e) => set("vendor", e.target.value)}
                  />
                </Field>
                <Field
                  label="Model"
                  htmlFor="d-model"
                  error={fieldError?.("model")}
                >
                  <Input
                    id="d-model"
                    value={draft.model}
                    onChange={(e) => set("model", e.target.value)}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Type"
                  htmlFor="d-type"
                  error={fieldError?.("typeSlug")}
                >
                  <Select
                    id="d-type"
                    value={draft.typeSlug}
                    onChange={(e) => {
                      const next = e.target.value;
                      const nextType = deviceType(next);
                      setDraft((current) => ({
                        ...current,
                        typeSlug: next,
                        // Changing type changes which spec shape applies, so
                        // the specs are reset rather than left invalid.
                        specs:
                          current.specs.kind === nextType.specKind
                            ? current.specs
                            : emptySpecs(nextType.specKind),
                        // Likewise anything the new type cannot have, so a
                        // panel is not left carrying a server's wattage.
                        ...(nextType.drawsPower
                          ? {}
                          : { powerIdleW: null, powerMaxW: null }),
                        ...(nextType.addressable ? {} : NO_ADDRESS),
                      }));
                    }}
                  >
                    {/* Only what belongs where it is: a server cannot become a
                        cloud service by a change of type. Its own type stays
                        listed, so a row left in the wrong place still reads. */}
                    {Object.values(DEVICE_TYPES)
                      .filter(
                        (t) =>
                          t.slug === device.typeSlug ||
                          belongsIn(t.slug, rack?.formFactor ?? null),
                      )
                      .map((t) => (
                        <option key={t.slug} value={t.slug}>
                          {t.label}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field
                  label="Status"
                  htmlFor="d-status"
                  error={fieldError?.("status")}
                >
                  <Select
                    id="d-status"
                    value={draft.status}
                    onChange={(e) =>
                      set("status", e.target.value as DeviceDraft["status"])
                    }
                  >
                    <option value="active">Active</option>
                    <option value="standby">Standby</option>
                    <option value="offline">Offline</option>
                    <option value="planned">Planned</option>
                    <option value="retired">Retired</option>
                  </Select>
                </Field>
              </div>
            </FieldGroup>

            <FieldGroup
              title="Placement"
              description={
                !rack
                  ? "This device is not in a rack or a location."
                  : inRack
                    ? `In ${rack.name}. Drag it in the rack or set the unit here — both do the same thing.`
                    : `In ${rack.name}, which has no rack units — things in it are not mounted at a position.`
              }
            >
              {/* A location has no rails, so there is nothing to be fixed to
                  and no unit to be at. Asking would only invite an answer
                  that has to be thrown away. */}
              {inRack && (
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label="Mounting"
                    htmlFor="d-mount"
                    error={fieldError?.("mountStyle")}
                  >
                    <Select
                      id="d-mount"
                      value={draft.mountStyle}
                      onChange={(e) => {
                        const style = e.target.value as MountStyle;
                        // The three fields move together, so picking one sets
                        // the others rather than leaving a combination that
                        // the server will only reject later.
                        setDraft((current) => ({
                          ...current,
                          mountStyle: style,
                          uStart: style === "rackmount" ? current.uStart : null,
                          parentDeviceId:
                            style === "rackmount" ? null : current.parentDeviceId,
                        }));
                      }}
                    >
                      {SELECTABLE_MOUNT_STYLES.map((style) => (
                        <option
                          key={style}
                          value={style}
                          // Being carried is not a free choice: it is what
                          // having a host means, so it follows the host rather
                          // than being picked on its own.
                          disabled={style !== "rackmount" && draft.parentDeviceId == null}
                        >
                          {MOUNT_STYLE_LABELS[style]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label="Lowest unit"
                    htmlFor="d-ustart"
                    error={fieldError?.("uStart")}
                    hint={rack ? `1 to ${rack.uHeight}` : undefined}
                  >
                    <Input
                      id="d-ustart"
                      type="number"
                      min={1}
                      max={rack?.uHeight ?? 100}
                      mono
                      value={draft.uStart ?? ""}
                      disabled={draft.mountStyle !== "rackmount"}
                      onChange={(e) =>
                        set(
                          "uStart",
                          e.target.value === "" ? null : Number(e.target.value),
                        )
                      }
                    />
                  </Field>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={carried ? "Clearance (U)" : "Height (U)"}
                  htmlFor="d-uheight"
                  error={fieldError?.("uHeight")}
                  hint={
                    carried
                      ? "How much room it needs above whatever it stands on."
                      : undefined
                  }
                >
                  <Input
                    id="d-uheight"
                    type="number"
                    min={1}
                    max={60}
                    mono
                    value={draft.uHeight}
                    onChange={(e) => set("uHeight", Number(e.target.value))}
                  />
                </Field>
                <Field
                  label="Position across"
                  htmlFor="d-width"
                  error={fieldError?.("widthFraction")}
                  hint="Two half-width devices share one unit."
                >
                  <Select
                    id="d-width"
                    value={draft.widthFraction}
                    onChange={(e) =>
                      set("widthFraction", e.target.value as WidthFraction)
                    }
                  >
                    {WIDTH_FRACTIONS.map((fraction) => (
                      <option key={fraction} value={fraction}>
                        {WIDTH_FRACTION_LABELS[fraction]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Rack width"
                  htmlFor="d-mountwidth"
                  error={fieldError?.("mountWidth")}
                  hint="What size rails it is built for. Narrower gear fits a wider rack."
                >
                  <Select
                    id="d-mountwidth"
                    value={draft.mountWidth}
                    onChange={(e) =>
                      set("mountWidth", e.target.value as MountWidth)
                    }
                  >
                    {MOUNT_WIDTHS.map((width) => {
                      // A width this rack could never take is shown rather than
                      // hidden, so a device that arrived too wide still reads
                      // honestly while it is being corrected.
                      const wontFit = !fitsRackWidth(width, rackWidth);
                      return (
                        <option
                          key={width}
                          value={width}
                          disabled={wontFit && draft.mountWidth !== width}
                          title={
                            wontFit ? `Too wide for ${rack?.name ?? "this rack"}` : undefined
                          }
                        >
                          {MOUNT_WIDTH_LABELS[width]}
                          {wontFit ? " — too wide for this rack" : ""}
                        </option>
                      );
                    })}
                  </Select>
                </Field>
                <Field
                  label="Face"
                  htmlFor="d-face"
                  error={fieldError?.("face")}
                >
                  <Select
                    id="d-face"
                    value={draft.face}
                    onChange={(e) =>
                      set("face", e.target.value as DeviceDraft["face"])
                    }
                  >
                    <option value="both">Both</option>
                    <option value="front">Front only</option>
                    <option value="rear">Rear only</option>
                  </Select>
                </Field>
              </div>

              {offerableHosts.length > 0 && (
                <Field
                  label={hostWording.fieldLabel}
                  htmlFor="d-parent"
                  error={fieldError?.("parentDeviceId")}
                  hint={hostWording.hint}
                >
                  <Select
                    id="d-parent"
                    value={draft.parentDeviceId ?? ""}
                    onChange={(e) => {
                      const value = e.target.value || null;
                      const host = offerableHosts.find((h) => h.id === value);
                      setDraft((current) => ({
                        ...current,
                        parentDeviceId: value,
                        // Which mount style a host implies is the host's
                        // business: a shelf holds, a board carries.
                        mountStyle: host
                          ? (hostingOf(host.typeSlug)?.childMountStyle ?? current.mountStyle)
                          : current.mountStyle,
                        uStart: value ? null : current.uStart,
                      }));
                    }}
                  >
                    <option value="">{hostWording.emptyOption}</option>
                    {/* Shelves and boards are different enough that mixing
                        them in one flat list reads as a mistake. */}
                    {(["shelf", "attached"] as const).map((style) => {
                      const group = offerableHosts.filter(
                        (host) => deviceType(host.typeSlug).hosting === style,
                      );
                      if (group.length === 0) return null;
                      return (
                        <optgroup
                          key={style}
                          label={style === "shelf" ? "Shelves" : "Boards"}
                        >
                          {group.map((host) => (
                            <option key={host.id} value={host.id}>
                              {host.name}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </Select>
                </Field>
              )}

              {/* One click, and it does not wait on the rest of the draft —
                  taking a board off its host is not an edit you want to have
                  to remember to save. */}
              {device.parentDeviceId && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  onClick={() => onDetach(device.id)}
                >
                  Take it off {hostName ?? "its host"}
                </Button>
              )}
            </FieldGroup>

            {/* What this device is carrying. Children are otherwise
                unreachable: only rack-mounted devices with a unit can be
                clicked in the rack, so without this list a HAT could be added
                and then never selected again. */}
            {(device.children.length > 0 || hostingOf(draft.typeSlug)) && (
              <FieldGroup
                title={hostingOf(draft.typeSlug)?.childrenHeading ?? "Carried by it"}
                description={
                  device.children.length > 0
                    ? undefined
                    : "Nothing is mounted on this yet."
                }
              >
                {device.children.length > 0 && (
                  <ul className="flex flex-col gap-1">
                    {device.children.map((child) => (
                      <li key={child.id}>
                        <button
                          type="button"
                          onClick={() => onSelectDevice(child.id)}
                          className="w-full flex items-center gap-2 rounded border border-hairline bg-surface-2/60 px-2 py-1.5 text-left hover:border-accent/50 transition-colors"
                        >
                          <Icon
                            name={iconForDeviceType(child.typeSlug)}
                            size={13}
                            className="text-ink-muted shrink-0"
                          />
                          <span className="text-xs text-ink truncate">
                            {child.name}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {hostingOf(draft.typeSlug) && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onAddTo(device.id)}
                  >
                    <Icon name="plus" size={13} />
                    {deviceType(draft.typeSlug).hosting === "shelf"
                      ? "Add to this shelf"
                      : "Add an attached board"}
                  </Button>
                )}
              </FieldGroup>
            )}

            {showPower && (
              <FieldGroup
                title="Power"
                description="Used for the lab's power budget and the per-circuit warnings."
              >
                {/* Only reachable because something is already recorded — see
                    `showPower`. */}
                {!type.drawsPower && (
                  <Notice tone="warning">
                    A {type.label.toLowerCase()} draws no power. Clear these.
                  </Notice>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label="Idle draw (W)"
                    htmlFor="d-idle"
                    error={fieldError?.("powerIdleW")}
                  >
                    <Input
                      id="d-idle"
                      type="number"
                      min={0}
                      mono
                      value={draft.powerIdleW ?? ""}
                      onChange={(e) =>
                        set(
                          "powerIdleW",
                          e.target.value === "" ? null : Number(e.target.value),
                        )
                      }
                    />
                  </Field>
                  <Field
                    label="Peak draw (W)"
                    htmlFor="d-max"
                    error={fieldError?.("powerMaxW")}
                  >
                    <Input
                      id="d-max"
                      type="number"
                      min={0}
                      mono
                      value={draft.powerMaxW ?? ""}
                      onChange={(e) =>
                        set(
                          "powerMaxW",
                          e.target.value === "" ? null : Number(e.target.value),
                        )
                      }
                    />
                  </Field>
                </div>
              </FieldGroup>
            )}

            <FieldGroup
              title="Operational detail"
              description="Most of this can be hidden from the public site in Settings → Visibility."
            >
              <div className="grid grid-cols-2 gap-3">
                {showAddress("hostname") && (
                  <Field
                    label="Hostname"
                    htmlFor="d-host"
                    error={fieldError?.("hostname")}
                  >
                    <Input
                      id="d-host"
                      mono
                      value={draft.hostname}
                      onChange={(e) => set("hostname", e.target.value)}
                    />
                  </Field>
                )}
                {showAddress("primaryIp") && (
                  <Field
                    label="IP address"
                    htmlFor="d-ip"
                    error={fieldError?.("primaryIp")}
                  >
                    <Input
                      id="d-ip"
                      mono
                      value={draft.primaryIp}
                      onChange={(e) => set("primaryIp", e.target.value)}
                    />
                  </Field>
                )}
                {showAddress("macAddress") && (
                  <Field
                    label="MAC address"
                    htmlFor="d-mac"
                    error={fieldError?.("macAddress")}
                  >
                    <Input
                      id="d-mac"
                      mono
                      value={draft.macAddress}
                      onChange={(e) => set("macAddress", e.target.value)}
                    />
                  </Field>
                )}
                <Field
                  label="Serial number"
                  htmlFor="d-serial"
                  error={fieldError?.("serialNumber")}
                >
                  <Input
                    id="d-serial"
                    mono
                    value={draft.serialNumber}
                    onChange={(e) => set("serialNumber", e.target.value)}
                  />
                </Field>
                {showAddress("firmwareVersion") && (
                  <Field
                    label="Firmware"
                    htmlFor="d-fw"
                    error={fieldError?.("firmwareVersion")}
                  >
                    <Input
                      id="d-fw"
                      mono
                      value={draft.firmwareVersion}
                      onChange={(e) => set("firmwareVersion", e.target.value)}
                    />
                  </Field>
                )}
                <Field
                  label="Asset tag"
                  htmlFor="d-asset"
                  error={fieldError?.("assetTag")}
                >
                  <Input
                    id="d-asset"
                    mono
                    value={draft.assetTag}
                    onChange={(e) => set("assetTag", e.target.value)}
                  />
                </Field>
              </div>
              {showAddress("managementUrl") && (
                <Field
                  label="Management URL"
                  htmlFor="d-mgmt"
                  error={fieldError?.("managementUrl")}
                >
                  <Input
                    id="d-mgmt"
                    value={draft.managementUrl}
                    placeholder="https://idrac.lan"
                    onChange={(e) => set("managementUrl", e.target.value)}
                  />
                </Field>
              )}
            </FieldGroup>

            {/* Money and dates. All three are masked for visitors by default —
                `hideCosts` and `hidePurchaseDates` were guarding columns nothing
                could fill, and the invested total was computed and shown
                nowhere. */}
            <FieldGroup
              title="Ownership"
              description="Hidden from visitors by default. The prices add up to the lab's total on the statistics page."
            >
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Price"
                  htmlFor="d-price"
                  error={fieldError?.("priceCents")}
                  hint="In cents, so 129900 is 1,299.00."
                >
                  <Input
                    id="d-price"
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
                <Field
                  label="Bought"
                  htmlFor="d-bought"
                  error={fieldError?.("purchasedAt")}
                >
                  <Input
                    id="d-bought"
                    type="date"
                    mono
                    value={draft.purchasedAt ?? ""}
                    onChange={(e) =>
                      set("purchasedAt", e.target.value || null)
                    }
                  />
                </Field>
              </div>
              <Field
                label="Warranty until"
                htmlFor="d-warranty"
                error={fieldError?.("warrantyUntil")}
              >
                <Input
                  id="d-warranty"
                  type="date"
                  mono
                  value={draft.warrantyUntil ?? ""}
                  onChange={(e) => set("warrantyUntil", e.target.value || null)}
                />
              </Field>
            </FieldGroup>

            {/* The column, the relation and the import path all existed; only
                racks ever had a picker, so a device could never be
                photographed. */}
            <FieldGroup
              title="Photograph"
              description="Shown on this device's panel."
            >
              <RackImagePicker
                value={draft.imageId}
                onChange={(imageId) => set("imageId", imageId)}
                subject="device"
              />
            </FieldGroup>

            <FieldGroup title="Notes">
              <Field
                label="Public note"
                htmlFor="d-notes"
                error={fieldError?.("notesMarkdown")}
                hint="Markdown. Shown on the device's panel."
              >
                <Textarea
                  id="d-notes"
                  rows={4}
                  value={draft.notesMarkdown}
                  onChange={(e) => set("notesMarkdown", e.target.value)}
                />
              </Field>
              <Field
                label="Private note"
                htmlFor="d-private"
                error={fieldError?.("privateNotes")}
                hint="Only ever visible here."
              >
                <Textarea
                  id="d-private"
                  rows={3}
                  value={draft.privateNotes}
                  onChange={(e) => set("privateNotes", e.target.value)}
                />
              </Field>
              <Toggle
                checked={draft.isPublic}
                onChange={(value) => set("isPublic", value)}
                label="Show on the public site"
                hint="Hiding a device also hides every cable that ends on it."
              />
            </FieldGroup>
          </>
        )}

        {activeTab === "specs" && (
          <SpecsForm
            specs={draft.specs}
            onChange={(specs) => set("specs", specs)}
            typeSlug={draft.typeSlug}
            fieldError={specFieldError}
            errorPaths={specErrorPaths}
          />
        )}

        {activeTab === "ports" && (
          <div className="flex flex-col gap-3">
            {/* Only reachable at all because something is already recorded —
                see `tabs`. Said out loud so the data can be cleaned up rather
                than sitting there looking deliberate. */}
            {!type.hasPorts && (
              <Notice tone="warning">
                A {type.label.toLowerCase()} has nothing to plug a cable into.
                These ports are left over from an earlier edit or an import.
              </Notice>
            )}
            <p className="text-xs text-ink-muted leading-relaxed">
              {device.ports.length === 0
                ? "No ports recorded. Ports are what cables connect to, so adding them is what makes the network view work."
                : `${device.ports.length} ports recorded.`}
            </p>
            <ul className="flex flex-col gap-1">
              {device.ports.slice(0, 40).map((port) => (
                <li
                  key={port.id}
                  className="flex items-center justify-between gap-2 rounded border border-hairline bg-surface-2/40 px-2 py-1.5"
                >
                  <span className="text-xs font-mono text-ink truncate">
                    {port.label}
                  </span>
                  <span className="text-[10px] text-ink-muted shrink-0">
                    {port.kind}
                    {port.speedMbps ? ` · ${port.speedMbps} Mbps` : ""}
                    {port.poe !== "none" ? ` · PoE ${port.poe}` : ""} · {port.face}
                  </span>
                </li>
              ))}
            </ul>
            {device.ports.length > 40 && (
              <p className="text-[10px] text-ink-muted">
                Showing the first 40 of {device.ports.length}.
              </p>
            )}
            <Button onClick={onEditPorts} size="sm">
              <Icon name="cable" size={13} />
              Manage ports and cabling
            </Button>
          </div>
        )}

        {activeTab === "software" && (
          <div className="flex flex-col gap-3">
            {!type.hasSoftware && (
              <Notice tone="warning">
                A {type.label.toLowerCase()} does not run software. This is
                left over from an earlier edit or an import.
              </Notice>
            )}
            <p className="text-xs text-ink-muted leading-relaxed">
              The stack running on this machine — hypervisor, virtual machines,
              container runtime and the services on top. It nests as deep as it
              needs to.
            </p>
            {device.workloads.length === 0 ? (
              <p className="text-xs text-ink-muted">Nothing recorded yet.</p>
            ) : (
              <WorkloadSummary workloads={device.workloads} />
            )}
            <Button onClick={onEditSoftware} size="sm">
              <Icon name="layers" size={13} />
              Manage software stack
            </Button>
          </div>
        )}
      </div>

      <footer className="border-t border-hairline p-3 flex items-center gap-2 shrink-0">
        {confirmDelete ? (
          <>
            <span className="text-xs text-danger flex-1">Delete for good?</span>
            <Button size="sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" onClick={onDelete}>
              Delete
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              variant="danger"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete this device"
            >
              <Icon name="trash" size={13} />
            </Button>
            <span className="flex-1" />
            {dirty && (
              <span className="text-[10px] text-ink-muted">Unsaved changes</span>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={saving || !dirty}
              onClick={() => onSave(draft)}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        )}
      </footer>
    </div>
  );
}

function WorkloadSummary({
  workloads,
  depth = 0,
}: {
  workloads: LabDevice["workloads"];
  depth?: number;
}) {
  return (
    <ul
      className={cn(
        "flex flex-col gap-1",
        depth > 0 && "ml-3 pl-2 border-l border-hairline",
      )}
    >
      {workloads.map((workload) => (
        <li key={workload.id}>
          <div className="flex items-baseline gap-2">
            <span className="text-xs text-ink truncate">{workload.name}</span>
            <span className="text-[9px] uppercase tracking-wide text-ink-muted shrink-0">
              {workload.kind}
            </span>
          </div>
          {workload.children.length > 0 && (
            <WorkloadSummary workloads={workload.children} depth={depth + 1} />
          )}
        </li>
      ))}
    </ul>
  );
}

