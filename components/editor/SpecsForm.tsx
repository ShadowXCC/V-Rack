"use client";

import * as React from "react";
import {
  NIC_PORT_KINDS,
  PCIE_CARD_KINDS,
  PCIE_GENERATIONS,
  PORT_KINDS,
  POE_MODES,
  RAM_TYPES,
  STORAGE_FORM_FACTORS,
  STORAGE_MEDIA,
  STORAGE_PROTOCOLS,
  pcieBandwidthGbps,
  totalRamGb,
  totalStorageTb,
  type PcieCard,
  type Storage,
} from "@/lib/specs/common";
import { portKindLabel } from "@/lib/specs/cabling";
import type { DeviceSpecs } from "@/lib/specs/schemas";
import { Button } from "@/components/ui/Button";
import {
  Field,
  FieldGroup,
  Input,
  Select,
  Textarea,
} from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";

/**
 * Per-type hardware specifications.
 *
 * The form shown is driven by the spec's `kind`, so a switch never gets asked
 * about CPU coolers and a server never gets asked about PoE budget. Repeating
 * sections (memory sticks, drive groups, expansion cards) are editable lists,
 * because that is genuinely how the hardware is arranged.
 */

export function SpecsForm({
  specs,
  onChange,
  typeSlug,
  fieldError,
  errorPaths,
}: {
  specs: DeviceSpecs;
  onChange: (specs: DeviceSpecs) => void;
  /**
   * The device's type, for the kinds that several types share and describe
   * differently — a bucket has a capacity, not a vCPU count.
   */
  typeSlug?: string;
  /** Messages from the last failed save, by path relative to `specs`. */
  fieldError?: (path: string) => string[] | undefined;
  /** Every path those messages are under, relative to `specs`. */
  errorPaths?: readonly string[];
}) {
  const errors = React.useMemo<SpecErrors>(
    () => ({
      at: (path) => fieldError?.(path),
      under: (prefix) => {
        const messages = (errorPaths ?? [])
          .filter((path) => path === prefix || path.startsWith(`${prefix}.`))
          .flatMap((path) => fieldError?.(path) ?? []);
        return messages.length ? [...new Set(messages)] : undefined;
      },
    }),
    [fieldError, errorPaths],
  );

  return (
    <SpecErrorContext value={errors}>
      {formFor(specs, onChange, typeSlug)}
    </SpecErrorContext>
  );
}

/**
 * The return type is annotated on purpose. With every kind handled and no
 * `default:`, adding a twelfth spec kind makes this function fall through and
 * return `undefined`, which is a compile error rather than a form that silently
 * shows nothing — which is exactly how five kinds came to have no editor.
 */
function formFor(
  specs: DeviceSpecs,
  onChange: (specs: DeviceSpecs) => void,
  typeSlug: string | undefined,
): React.ReactElement {
  switch (specs.kind) {
    case "compute":
      return <ComputeSpecs specs={specs} onChange={onChange} />;
    case "network":
      return <NetworkSpecs specs={specs} onChange={onChange} />;
    case "pdu":
      return <PduSpecs specs={specs} onChange={onChange} />;
    case "disk-shelf":
      return <DiskShelfSpecs specs={specs} onChange={onChange} />;
    case "cloud":
      return <CloudSpecs specs={specs} onChange={onChange} typeSlug={typeSlug} />;
    case "generic":
      return <GenericSpecs specs={specs} onChange={onChange} />;
    case "ups":
      return <UpsSpecs specs={specs} onChange={onChange} />;
    case "patch-panel":
      return <PatchPanelSpecs specs={specs} onChange={onChange} />;
    case "shelf":
      return <ShelfSpecs specs={specs} onChange={onChange} />;
    case "monitor":
      return <MonitorSpecs specs={specs} onChange={onChange} />;
    case "kvm":
      return <KvmSpecs specs={specs} onChange={onChange} />;
  }
}

/* -------------------------------------------------------------------------- */

/**
 * Where the last failed save found a problem, relative to `specs`.
 *
 * Context rather than a prop, because the fields sit inside eleven forms and
 * the lists within them, and each only needs to ask about its own path.
 */
interface SpecErrors {
  /** Messages for exactly this path, e.g. `cpu.cores` or `ram.0.gbPerModule`. */
  at: (path: string) => string[] | undefined;
  /** Messages for this path and everything under it. */
  under: (prefix: string) => string[] | undefined;
}

const SpecErrorContext = React.createContext<SpecErrors>({
  at: () => undefined,
  under: () => undefined,
});

function useSpecErrors(): SpecErrors {
  return React.useContext(SpecErrorContext);
}

type Setter<T> = (patch: Partial<T>) => void;

function useSetter<T extends DeviceSpecs>(
  specs: T,
  onChange: (specs: DeviceSpecs) => void,
): Setter<T> {
  return (patch) => onChange({ ...specs, ...patch } as DeviceSpecs);
}

function num(value: string): number | undefined {
  if (value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * A card with a new kind, minus what only the old kind could have — VRAM is a
 * GPU's and ports are a NIC's, and stale ones would otherwise ride along.
 */
function withKind(card: PcieCard, kind: PcieCard["kind"]): PcieCard {
  const next: PcieCard = { ...card, kind };
  if (kind !== "gpu") delete next.vramGb;
  if (kind !== "nic") {
    delete next.portKind;
    delete next.portCount;
    delete next.portSpeedMbps;
  }
  return kind === "nic" ? withNicPorts(next, {}) : next;
}

/**
 * A NIC with its ports changed, and an id to tie those ports to.
 *
 * The id is made here rather than on the server: one the server made up would
 * leave the saved card different from this draft, which would then read as
 * unsaved and, saved again, make a second set of ports.
 */
function withNicPorts(
  card: PcieCard,
  patch: Pick<PcieCard, "portKind" | "portCount" | "portSpeedMbps">,
): PcieCard {
  return { ...card, ...patch, id: card.id ?? cardId() };
}

const CARD_ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/**
 * `getRandomValues` rather than `randomUUID`, which a browser only offers on a
 * secure origin — and a lab is often reached over plain http on the LAN.
 */
function cardId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => CARD_ID_ALPHABET[b % CARD_ID_ALPHABET.length]).join("");
}

function ListSection<T>({
  title,
  description,
  path,
  items,
  onAdd,
  onRemove,
  addLabel,
  render,
}: {
  title: string;
  description?: string;
  /** The list's own path, for problems with the list as a whole. */
  path?: string;
  items: T[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  addLabel: string;
  render: (item: T, index: number) => React.ReactNode;
}) {
  const { at } = useSpecErrors();
  const errors = path ? at(path) : undefined;

  return (
    <FieldGroup
      title={title}
      description={description}
      actions={
        <Button size="sm" onClick={onAdd}>
          <Icon name="plus" size={12} />
          {addLabel}
        </Button>
      }
    >
      {errors?.map((message) => (
        <p key={message} className="text-xs text-danger leading-relaxed">
          {message}
        </p>
      ))}
      {items.length === 0 && (
        <p className="text-xs text-ink-muted">Nothing recorded.</p>
      )}
      {items.map((item, index) => (
        <div
          key={index}
          className="rounded-md border border-hairline bg-surface-2/40 p-3 relative"
        >
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={`Remove entry ${index + 1}`}
            className="absolute right-2 top-2 rounded p-1 text-ink-muted hover:text-danger transition-colors"
          >
            <Icon name="close" size={12} />
          </button>
          {render(item, index)}
        </div>
      ))}
    </FieldGroup>
  );
}

/* -------------------------------------------------------------------------- */
/* Compute                                                                    */
/* -------------------------------------------------------------------------- */

function ComputeSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "compute" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();
  const cpu = specs.cpu ?? {};
  const ram = specs.ram ?? [];
  const storage = specs.storage ?? [];
  const pcie = specs.pcie ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="CPU">
        <Field
          label="Model"
          htmlFor="cpu-name"
          error={at("cpu.name")}
        >
          <Input
            id="cpu-name"
            value={cpu.name ?? ""}
            placeholder="Xeon E5-2650 v4"
            onChange={(e) => set({ cpu: { ...cpu, name: e.target.value } })}
          />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field
            label="Sockets"
            htmlFor="cpu-count"
            error={at("cpu.count")}
          >
            <Input
              id="cpu-count"
              type="number"
              min={1}
              mono
              value={cpu.count ?? ""}
              onChange={(e) =>
                set({ cpu: { ...cpu, count: num(e.target.value) } })
              }
            />
          </Field>
          <Field
            label="Cores each"
            htmlFor="cpu-cores"
            error={at("cpu.cores")}
          >
            <Input
              id="cpu-cores"
              type="number"
              min={1}
              mono
              value={cpu.cores ?? ""}
              onChange={(e) =>
                set({ cpu: { ...cpu, cores: num(e.target.value) } })
              }
            />
          </Field>
          <Field
            label="Threads each"
            htmlFor="cpu-threads"
            error={at("cpu.threads")}
          >
            <Input
              id="cpu-threads"
              type="number"
              min={1}
              mono
              value={cpu.threads ?? ""}
              onChange={(e) =>
                set({ cpu: { ...cpu, threads: num(e.target.value) } })
              }
            />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field
            label="Base GHz"
            htmlFor="cpu-base"
            error={at("cpu.baseClockGhz")}
          >
            <Input
              id="cpu-base"
              type="number"
              step="0.1"
              mono
              value={cpu.baseClockGhz ?? ""}
              onChange={(e) =>
                set({ cpu: { ...cpu, baseClockGhz: num(e.target.value) } })
              }
            />
          </Field>
          <Field
            label="Boost GHz"
            htmlFor="cpu-boost"
            error={at("cpu.boostClockGhz")}
          >
            <Input
              id="cpu-boost"
              type="number"
              step="0.1"
              mono
              value={cpu.boostClockGhz ?? ""}
              onChange={(e) =>
                set({ cpu: { ...cpu, boostClockGhz: num(e.target.value) } })
              }
            />
          </Field>
          <Field
            label="TDP (W)"
            htmlFor="cpu-tdp"
            error={at("cpu.tdpW")}
          >
            <Input
              id="cpu-tdp"
              type="number"
              mono
              value={cpu.tdpW ?? ""}
              onChange={(e) =>
                set({ cpu: { ...cpu, tdpW: num(e.target.value) } })
              }
            />
          </Field>
        </div>
        <Field
          label="Socket"
          htmlFor="cpu-socket"
          error={at("cpu.socket")}
        >
          <Input
            id="cpu-socket"
            value={cpu.socket ?? ""}
            placeholder="LGA2011-3"
            onChange={(e) => set({ cpu: { ...cpu, socket: e.target.value } })}
          />
        </Field>
      </FieldGroup>

      <ListSection
        title={`Memory${totalRamGb(ram) ? ` · ${totalRamGb(ram)} GB` : ""}`}
        description="One entry per kit. Total capacity is worked out from the count and size."
        path="ram"
        items={ram}
        addLabel="Add memory"
        onAdd={() => set({ ram: [...ram, {}] })}
        onRemove={(i) => set({ ram: ram.filter((_, n) => n !== i) })}
        render={(module, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Modules"
                htmlFor={`ram-count-${i}`}
                error={at(`ram.${i}.moduleCount`)}
              >
                <Input
                  id={`ram-count-${i}`}
                  type="number"
                  min={1}
                  mono
                  value={module.moduleCount ?? ""}
                  onChange={(e) => {
                    const next = [...ram];
                    next[i] = { ...module, moduleCount: num(e.target.value) };
                    set({ ram: next });
                  }}
                />
              </Field>
              <Field
                label="GB each"
                htmlFor={`ram-size-${i}`}
                error={at(`ram.${i}.gbPerModule`)}
              >
                <Input
                  id={`ram-size-${i}`}
                  type="number"
                  min={1}
                  mono
                  value={module.gbPerModule ?? ""}
                  onChange={(e) => {
                    const next = [...ram];
                    next[i] = { ...module, gbPerModule: num(e.target.value) };
                    set({ ram: next });
                  }}
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field
                label="Type"
                htmlFor={`ram-type-${i}`}
                error={at(`ram.${i}.type`)}
              >
                <Select
                  id={`ram-type-${i}`}
                  value={module.type ?? ""}
                  onChange={(e) => {
                    const next = [...ram];
                    next[i] = {
                      ...module,
                      type: (e.target.value ||
                        undefined) as (typeof RAM_TYPES)[number],
                    };
                    set({ ram: next });
                  }}
                >
                  <option value="">—</option>
                  {RAM_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.toUpperCase()}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="MT/s"
                htmlFor={`ram-speed-${i}`}
                error={at(`ram.${i}.speedMts`)}
              >
                <Input
                  id={`ram-speed-${i}`}
                  type="number"
                  mono
                  value={module.speedMts ?? ""}
                  onChange={(e) => {
                    const next = [...ram];
                    next[i] = { ...module, speedMts: num(e.target.value) };
                    set({ ram: next });
                  }}
                />
              </Field>
              <Field
                label="Channels"
                htmlFor={`ram-ch-${i}`}
                error={at(`ram.${i}.channels`)}
              >
                <Input
                  id={`ram-ch-${i}`}
                  type="number"
                  mono
                  value={module.channels ?? ""}
                  onChange={(e) => {
                    const next = [...ram];
                    next[i] = { ...module, channels: num(e.target.value) };
                    set({ ram: next });
                  }}
                />
              </Field>
            </div>
            <Field
              label="Part number"
              htmlFor={`ram-pn-${i}`}
              error={at(`ram.${i}.partNumber`)}
            >
              <Input
                id={`ram-pn-${i}`}
                mono
                value={module.partNumber ?? ""}
                onChange={(e) => {
                  const next = [...ram];
                  next[i] = { ...module, partNumber: e.target.value };
                  set({ ram: next });
                }}
              />
            </Field>
            <div className="flex gap-4">
              <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={module.ecc ?? false}
                  onChange={(e) => {
                    const next = [...ram];
                    next[i] = { ...module, ecc: e.target.checked };
                    set({ ram: next });
                  }}
                />
                ECC
              </label>
              <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={module.registered ?? false}
                  onChange={(e) => {
                    const next = [...ram];
                    next[i] = { ...module, registered: e.target.checked };
                    set({ ram: next });
                  }}
                />
                Registered
              </label>
            </div>
          </div>
        )}
      />

      <StorageList
        title={`Storage${totalStorageTb(storage) ? ` · ${totalStorageTb(storage).toFixed(1)} TB` : ""}`}
        description="Group drives that are the same — twelve identical disks are one entry, not twelve."
        idPrefix="st"
        path="storage"
        items={storage}
        onChange={(next) => set({ storage: next })}
      />

      <ListSection
        title="Expansion cards"
        description="Bandwidth is worked out from the generation and lane count, so it can never disagree with them."
        path="pcie"
        items={pcie}
        addLabel="Add card"
        onAdd={() => set({ pcie: [...pcie, {}] })}
        onRemove={(i) => set({ pcie: pcie.filter((_, n) => n !== i) })}
        render={(card, i) => {
          const bandwidth = pcieBandwidthGbps(card);
          return (
            <div className="flex flex-col gap-3 pr-6">
              <Field
                label="Card"
                htmlFor={`pcie-name-${i}`}
                error={at(`pcie.${i}.name`)}
              >
                <Input
                  id={`pcie-name-${i}`}
                  value={card.name ?? ""}
                  placeholder="LSI 9300-16i"
                  onChange={(e) => {
                    const next = [...pcie];
                    next[i] = { ...card, name: e.target.value };
                    set({ pcie: next });
                  }}
                />
              </Field>
              <div className="grid grid-cols-3 gap-3">
                <Field
                  label="Kind"
                  htmlFor={`pcie-kind-${i}`}
                  error={at(`pcie.${i}.kind`)}
                >
                  <Select
                    id={`pcie-kind-${i}`}
                    value={card.kind ?? ""}
                    onChange={(e) => {
                      const next = [...pcie];
                      next[i] = withKind(
                        card,
                        (e.target.value ||
                          undefined) as (typeof PCIE_CARD_KINDS)[number],
                      );
                      set({ pcie: next });
                    }}
                  >
                    <option value="">—</option>
                    {PCIE_CARD_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k.toUpperCase()}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="PCIe gen"
                  htmlFor={`pcie-gen-${i}`}
                  error={at(`pcie.${i}.generation`)}
                >
                  <Select
                    id={`pcie-gen-${i}`}
                    value={card.generation ?? ""}
                    onChange={(e) => {
                      const next = [...pcie];
                      next[i] = {
                        ...card,
                        generation: (e.target.value ||
                          undefined) as (typeof PCIE_GENERATIONS)[number],
                      };
                      set({ pcie: next });
                    }}
                  >
                    <option value="">—</option>
                    {PCIE_GENERATIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Lanes"
                  htmlFor={`pcie-lanes-${i}`}
                  error={at(`pcie.${i}.lanes`)}
                >
                  <Input
                    id={`pcie-lanes-${i}`}
                    type="number"
                    min={1}
                    max={32}
                    mono
                    value={card.lanes ?? ""}
                    onChange={(e) => {
                      const next = [...pcie];
                      next[i] = { ...card, lanes: num(e.target.value) };
                      set({ pcie: next });
                    }}
                  />
                </Field>
              </div>
              {bandwidth != null && (
                <p className="text-[11px] text-ink-muted font-mono">
                  = {bandwidth} GB/s
                </p>
              )}
              {card.kind === "nic" && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <Field
                      label="Port type"
                      htmlFor={`pcie-port-kind-${i}`}
                      error={at(`pcie.${i}.portKind`)}
                    >
                      <Select
                        id={`pcie-port-kind-${i}`}
                        value={card.portKind ?? ""}
                        onChange={(e) => {
                          const next = [...pcie];
                          next[i] = withNicPorts(card, {
                            portKind: (e.target.value ||
                              undefined) as PcieCard["portKind"],
                          });
                          set({ pcie: next });
                        }}
                      >
                        <option value="">—</option>
                        {NIC_PORT_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {portKindLabel(k)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field
                      label="Ports"
                      htmlFor={`pcie-port-count-${i}`}
                      error={at(`pcie.${i}.portCount`)}
                    >
                      <Input
                        id={`pcie-port-count-${i}`}
                        type="number"
                        min={1}
                        max={16}
                        mono
                        value={card.portCount ?? ""}
                        onChange={(e) => {
                          const next = [...pcie];
                          next[i] = withNicPorts(card, {
                            portCount: num(e.target.value),
                          });
                          set({ pcie: next });
                        }}
                      />
                    </Field>
                    <Field
                      label="Speed (Mbps)"
                      htmlFor={`pcie-port-speed-${i}`}
                      error={at(`pcie.${i}.portSpeedMbps`)}
                    >
                      <Input
                        id={`pcie-port-speed-${i}`}
                        type="number"
                        mono
                        value={card.portSpeedMbps ?? ""}
                        onChange={(e) => {
                          const next = [...pcie];
                          next[i] = withNicPorts(card, {
                            portSpeedMbps: num(e.target.value),
                          });
                          set({ pcie: next });
                        }}
                      />
                    </Field>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Added to Ports on save.
                  </p>
                </>
              )}
              {/* Shown for a non-GPU only when a value is already there, so an
                  imported one can still be seen and cleared. */}
              {(card.kind === "gpu" || card.vramGb != null) && (
                <Field
                  label="VRAM (GB)"
                  htmlFor={`pcie-vram-${i}`}
                  error={at(`pcie.${i}.vramGb`)}
                >
                  <Input
                    id={`pcie-vram-${i}`}
                    type="number"
                    mono
                    value={card.vramGb ?? ""}
                    onChange={(e) => {
                      const next = [...pcie];
                      next[i] = { ...card, vramGb: num(e.target.value) };
                      set({ pcie: next });
                    }}
                  />
                </Field>
              )}
            </div>
          );
        }}
      />

      <FieldGroup title="Build">
        <Field
          label="Motherboard"
          htmlFor="mb"
          error={at("motherboard")}
        >
          <Input
            id="mb"
            value={specs.motherboard ?? ""}
            onChange={(e) => set({ motherboard: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="PSU wattage"
            htmlFor="psu-w"
            error={at("psu.wattage")}
          >
            <Input
              id="psu-w"
              type="number"
              mono
              value={specs.psu?.wattage ?? ""}
              onChange={(e) =>
                set({ psu: { ...specs.psu, wattage: num(e.target.value) } })
              }
            />
          </Field>
          <Field
            label="PSU count"
            htmlFor="psu-c"
            error={at("psu.count")}
          >
            <Input
              id="psu-c"
              type="number"
              mono
              value={specs.psu?.count ?? ""}
              onChange={(e) =>
                set({ psu: { ...specs.psu, count: num(e.target.value) } })
              }
            />
          </Field>
        </div>
        <Field
          label="PSU model"
          htmlFor="psu-n"
          error={at("psu.name")}
        >
          <Input
            id="psu-n"
            value={specs.psu?.name ?? ""}
            onChange={(e) => set({ psu: { ...specs.psu, name: e.target.value } })}
          />
        </Field>
        <Field
          label="CPU cooler"
          htmlFor="cooler"
          error={at("cooler.name")}
        >
          <Input
            id="cooler"
            value={specs.cooler?.name ?? ""}
            placeholder="Noctua NH-D15"
            onChange={(e) =>
              set({ cooler: { ...specs.cooler, name: e.target.value } })
            }
          />
        </Field>
        <Field
          label="Management controller"
          htmlFor="bmc"
          error={at("bmc")}
        >
          <Input
            id="bmc"
            value={specs.bmc ?? ""}
            placeholder="iDRAC8 Enterprise"
            onChange={(e) => set({ bmc: e.target.value })}
          />
        </Field>
      </FieldGroup>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function NetworkSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "network" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at, under } = useSpecErrors();
  const groups = specs.ports ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="Capability">
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Management"
            htmlFor="net-managed"
            error={at("managed")}
          >
            <Select
              id="net-managed"
              value={specs.managed ?? ""}
              onChange={(e) =>
                set({
                  managed: (e.target.value ||
                    undefined) as typeof specs.managed,
                })
              }
            >
              <option value="">—</option>
              <option value="unmanaged">Unmanaged</option>
              <option value="smart">Smart</option>
              <option value="managed">Managed</option>
              <option value="l3">Layer 3</option>
            </Select>
          </Field>
          <Field
            label="PoE budget (W)"
            htmlFor="net-poe"
            error={at("poeBudgetW")}
          >
            <Input
              id="net-poe"
              type="number"
              mono
              value={specs.poeBudgetW ?? ""}
              onChange={(e) => set({ poeBudgetW: num(e.target.value) })}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Switching capacity (Gbps)"
            htmlFor="net-cap"
            error={at("switchingCapacityGbps")}
          >
            <Input
              id="net-cap"
              type="number"
              mono
              value={specs.switchingCapacityGbps ?? ""}
              onChange={(e) =>
                set({ switchingCapacityGbps: num(e.target.value) })
              }
            />
          </Field>
          <Field
            label="Forwarding rate (Mpps)"
            htmlFor="net-fwd"
            hint="The other half of the datasheet pair — capacity is bandwidth, this is packet rate."
            error={at("forwardingRateMpps")}
          >
            <Input
              id="net-fwd"
              type="number"
              step="0.1"
              mono
              value={specs.forwardingRateMpps ?? ""}
              onChange={(e) => set({ forwardingRateMpps: num(e.target.value) })}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Antennas"
            htmlFor="net-antennas"
            error={at("antennaCount")}
          >
            <Input
              id="net-antennas"
              type="number"
              min={0}
              mono
              value={specs.antennaCount ?? ""}
              onChange={(e) => set({ antennaCount: num(e.target.value) })}
            />
          </Field>
          <Field
            label="Wi-Fi standards"
            htmlFor="net-wifi"
            hint="Comma separated, e.g. 802.11ax, 802.11ac."
            error={under("wifiStandards")}
          >
            <Input
              id="net-wifi"
              value={(specs.wifiStandards ?? []).join(", ")}
              onChange={(e) =>
                set({
                  wifiStandards: e.target.value
                    .split(",")
                    .map((part) => part.trim())
                    .filter(Boolean),
                })
              }
            />
          </Field>
        </div>
        <Field
          label="Firmware"
          htmlFor="net-fw"
          error={at("firmware")}
        >
          <Input
            id="net-fw"
            value={specs.firmware ?? ""}
            onChange={(e) => set({ firmware: e.target.value })}
          />
        </Field>
        <div className="flex gap-4">
          <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={specs.fanless ?? false}
              onChange={(e) => set({ fanless: e.target.checked })}
            />
            Fanless
          </label>
          <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={specs.stackable ?? false}
              onChange={(e) => set({ stackable: e.target.checked })}
            />
            Stackable
          </label>
        </div>
      </FieldGroup>

      <ListSection
        title="Port groups"
        description="How the datasheet describes it — a run of identical ports. Individual ports for cabling are managed separately."
        path="ports"
        items={groups}
        addLabel="Add group"
        onAdd={() =>
          set({ ports: [...groups, { kind: "rj45", count: 8, label: "" }] })
        }
        onRemove={(i) => set({ ports: groups.filter((_, n) => n !== i) })}
        render={(group, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <Field
              label="Label"
              htmlFor={`pg-label-${i}`}
              error={at(`ports.${i}.label`)}
            >
              <Input
                id={`pg-label-${i}`}
                value={group.label ?? ""}
                placeholder="PoE ports"
                onChange={(e) => {
                  const next = [...groups];
                  next[i] = { ...group, label: e.target.value };
                  set({ ports: next });
                }}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Count"
                htmlFor={`pg-count-${i}`}
                error={at(`ports.${i}.count`)}
              >
                <Input
                  id={`pg-count-${i}`}
                  type="number"
                  min={1}
                  mono
                  value={group.count}
                  onChange={(e) => {
                    const next = [...groups];
                    next[i] = { ...group, count: num(e.target.value) ?? 1 };
                    set({ ports: next });
                  }}
                />
              </Field>
              <Field
                label="Speed (Mbps)"
                htmlFor={`pg-speed-${i}`}
                error={at(`ports.${i}.speedMbps`)}
              >
                <Input
                  id={`pg-speed-${i}`}
                  type="number"
                  mono
                  value={group.speedMbps ?? ""}
                  onChange={(e) => {
                    const next = [...groups];
                    next[i] = { ...group, speedMbps: num(e.target.value) };
                    set({ ports: next });
                  }}
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Connector"
                htmlFor={`pg-kind-${i}`}
                error={at(`ports.${i}.kind`)}
              >
                <Select
                  id={`pg-kind-${i}`}
                  value={group.kind}
                  onChange={(e) => {
                    const next = [...groups];
                    next[i] = {
                      ...group,
                      kind: e.target.value as (typeof PORT_KINDS)[number],
                    };
                    set({ ports: next });
                  }}
                >
                  {PORT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="PoE"
                htmlFor={`pg-poe-${i}`}
                error={at(`ports.${i}.poe`)}
              >
                <Select
                  id={`pg-poe-${i}`}
                  value={group.poe ?? "none"}
                  onChange={(e) => {
                    const next = [...groups];
                    next[i] = {
                      ...group,
                      poe: e.target.value as (typeof POE_MODES)[number],
                    };
                    set({ ports: next });
                  }}
                >
                  {POE_MODES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>
        )}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function PduSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "pdu" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();
  const circuits = specs.circuits ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="Unit">
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Style"
            htmlFor="pdu-style"
            error={at("style")}
          >
            <Select
              id="pdu-style"
              value={specs.style ?? ""}
              onChange={(e) =>
                set({ style: (e.target.value || undefined) as typeof specs.style })
              }
            >
              <option value="">—</option>
              <option value="basic">Basic</option>
              <option value="metered">Metered</option>
              <option value="switched">Switched</option>
              <option value="ats">ATS</option>
              <option value="power-strip">Power strip</option>
            </Select>
          </Field>
          <Field
            label="Input voltage"
            htmlFor="pdu-v"
            error={at("inputVoltage")}
          >
            <Input
              id="pdu-v"
              type="number"
              mono
              value={specs.inputVoltage ?? ""}
              onChange={(e) => set({ inputVoltage: num(e.target.value) })}
            />
          </Field>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={specs.surgeProtection ?? false}
            onChange={(e) => set({ surgeProtection: e.target.checked })}
          />
          Surge protection
        </label>
      </FieldGroup>

      <ListSection
        title="Circuits"
        description="Each breaker separately — this is what lets the power view warn you before a circuit trips, rather than after."
        path="circuits"
        items={circuits}
        addLabel="Add circuit"
        onAdd={() =>
          set({
            circuits: [
              ...circuits,
              { label: `Bank ${circuits.length + 1}`, ampRating: 15, outletCount: 8 },
            ],
          })
        }
        onRemove={(i) => set({ circuits: circuits.filter((_, n) => n !== i) })}
        render={(circuit, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <Field
              label="Label"
              htmlFor={`c-label-${i}`}
              error={at(`circuits.${i}.label`)}
            >
              <Input
                id={`c-label-${i}`}
                value={circuit.label ?? ""}
                onChange={(e) => {
                  const next = [...circuits];
                  next[i] = { ...circuit, label: e.target.value };
                  set({ circuits: next });
                }}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Amp rating"
                htmlFor={`c-amp-${i}`}
                error={at(`circuits.${i}.ampRating`)}
              >
                <Input
                  id={`c-amp-${i}`}
                  type="number"
                  mono
                  value={circuit.ampRating}
                  onChange={(e) => {
                    const next = [...circuits];
                    next[i] = {
                      ...circuit,
                      ampRating: num(e.target.value) ?? 15,
                    };
                    set({ circuits: next });
                  }}
                />
              </Field>
              <Field
                label="Outlets"
                htmlFor={`c-out-${i}`}
                error={at(`circuits.${i}.outletCount`)}
              >
                <Input
                  id={`c-out-${i}`}
                  type="number"
                  mono
                  value={circuit.outletCount}
                  onChange={(e) => {
                    const next = [...circuits];
                    next[i] = {
                      ...circuit,
                      outletCount: num(e.target.value) ?? 8,
                    };
                    set({ circuits: next });
                  }}
                />
              </Field>
            </div>
          </div>
        )}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function DiskShelfSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "disk-shelf" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();
  const populated = specs.populated ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="Disk shelf">
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Bays"
          htmlFor="ds-bays"
          error={at("bayCount")}
        >
          <Input
            id="ds-bays"
            type="number"
            mono
            value={specs.bayCount ?? ""}
            onChange={(e) => set({ bayCount: num(e.target.value) })}
          />
        </Field>
        <Field
          label="Bay size"
          htmlFor="ds-ff"
          error={at("bayFormFactor")}
        >
          <Select
            id="ds-ff"
            value={specs.bayFormFactor ?? ""}
            onChange={(e) =>
              set({
                bayFormFactor: (e.target.value ||
                  undefined) as typeof specs.bayFormFactor,
              })
            }
          >
            <option value="">—</option>
            <option value="3.5in">3.5 inch</option>
            <option value="2.5in">2.5 inch</option>
            <option value="mixed">Mixed</option>
          </Select>
        </Field>
      </div>
      <Field
        label="Interface"
        htmlFor="ds-int"
        error={at("interface")}
      >
        <Input
          id="ds-int"
          value={specs.interface ?? ""}
          placeholder="6Gb SAS"
          onChange={(e) => set({ interface: e.target.value })}
        />
      </Field>
      <Field
        label="Expander modules"
        htmlFor="ds-em"
        error={at("expanderModules")}
      >
        <Input
          id="ds-em"
          type="number"
          mono
          value={specs.expanderModules ?? ""}
          onChange={(e) => set({ expanderModules: num(e.target.value) })}
        />
      </Field>
    </FieldGroup>

      {/* What is actually in the bays, which `computeStats` counts towards the
          lab's raw storage — so leaving it unfillable understated the total. */}
      <StorageList
        title={`Populated bays${
          totalStorageTb(populated) ? ` · ${totalStorageTb(populated).toFixed(1)} TB` : ""
        }`}
        description="Group drives that are the same — twelve identical disks are one entry, not twelve."
        idPrefix="dsst"
        path="populated"
        items={populated}
        onChange={(next) => set({ populated: next })}
      />
    </div>
  );
}

/**
 * Cloud types that are sized like a machine. A function, a bucket or a load
 * balancer has no vCPU count to record; anything unknown gets every field.
 */
const SIZED_CLOUD_TYPES = new Set([
  "cloud-instance",
  "cloud-container",
  "cloud-database",
  "cloud-service",
]);

function CloudSpecs({
  specs,
  onChange,
  typeSlug,
}: {
  specs: Extract<DeviceSpecs, { kind: "cloud" }>;
  onChange: (specs: DeviceSpecs) => void;
  typeSlug?: string;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();
  const storage = typeSlug === "cloud-storage";
  const sized = !typeSlug || SIZED_CLOUD_TYPES.has(typeSlug);

  const disk = (
    <Field
      label={storage ? "Capacity (GB)" : "Disk (GB)"}
      htmlFor="cl-disk"
      error={at("storageGb")}
    >
      <Input
        id="cl-disk"
        type="number"
        mono
        value={specs.storageGb ?? ""}
        onChange={(e) => set({ storageGb: num(e.target.value) })}
      />
    </Field>
  );

  return (
    <FieldGroup title="Cloud service">
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Provider"
          htmlFor="cl-prov"
          error={at("provider")}
        >
          <Input
            id="cl-prov"
            value={specs.provider ?? ""}
            onChange={(e) => set({ provider: e.target.value })}
          />
        </Field>
        <Field
          label="Region"
          htmlFor="cl-reg"
          error={at("region")}
        >
          <Input
            id="cl-reg"
            value={specs.region ?? ""}
            onChange={(e) => set({ region: e.target.value })}
          />
        </Field>
      </div>
      <Field
        label="Plan"
        htmlFor="cl-plan"
        error={at("plan")}
      >
        <Input
          id="cl-plan"
          value={specs.plan ?? ""}
          onChange={(e) => set({ plan: e.target.value })}
        />
      </Field>
      {sized ? (
        <div className="grid grid-cols-3 gap-3">
          <Field
            label="vCPU"
            htmlFor="cl-cpu"
            error={at("vcpu")}
          >
            <Input
              id="cl-cpu"
              type="number"
              mono
              value={specs.vcpu ?? ""}
              onChange={(e) => set({ vcpu: num(e.target.value) })}
            />
          </Field>
          <Field
            label="RAM (GB)"
            htmlFor="cl-ram"
            error={at("ramGb")}
          >
            <Input
              id="cl-ram"
              type="number"
              mono
              value={specs.ramGb ?? ""}
              onChange={(e) => set({ ramGb: num(e.target.value) })}
            />
          </Field>
          {disk}
        </div>
      ) : (
        storage && disk
      )}
      <Field
        label="Monthly cost (cents)"
        htmlFor="cl-cost"
        error={at("monthlyCostCents")}
      >
        <Input
          id="cl-cost"
          type="number"
          mono
          value={specs.monthlyCostCents ?? ""}
          onChange={(e) => set({ monthlyCostCents: num(e.target.value) })}
        />
      </Field>
      <Field
        label="What it is for"
        htmlFor="cl-purpose"
        hint="Why this lives off-site rather than in the rack."
        error={at("purpose")}
      >
        <Textarea
          id="cl-purpose"
          rows={2}
          value={specs.purpose ?? ""}
          onChange={(e) => set({ purpose: e.target.value })}
        />
      </Field>
      <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
        <input
          type="checkbox"
          checked={specs.publicIp ?? false}
          onChange={(e) => set({ publicIp: e.target.checked })}
        />
        Has a public address
      </label>
    </FieldGroup>
  );
}

function GenericSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "generic" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();
  const fields = specs.fields ?? [];

  return (
    <ListSection
      title="Custom fields"
      description="Anything the catalogue does not model. These show on the device's public panel exactly as written."
      path="fields"
      items={fields}
      addLabel="Add field"
      onAdd={() => set({ fields: [...fields, { label: "", value: "" }] })}
      onRemove={(i) => set({ fields: fields.filter((_, n) => n !== i) })}
      render={(field, i) => (
        <div className="grid grid-cols-2 gap-3 pr-6">
          <Field
            label="Label"
            htmlFor={`gf-l-${i}`}
            error={at(`fields.${i}.label`)}
          >
            <Input
              id={`gf-l-${i}`}
              value={field.label}
              onChange={(e) => {
                const next = [...fields];
                next[i] = { ...field, label: e.target.value };
                set({ fields: next });
              }}
            />
          </Field>
          <Field
            label="Value"
            htmlFor={`gf-v-${i}`}
            error={at(`fields.${i}.value`)}
          >
            <Input
              id={`gf-v-${i}`}
              value={field.value}
              onChange={(e) => {
                const next = [...fields];
                next[i] = { ...field, value: e.target.value };
                set({ fields: next });
              }}
            />
          </Field>
        </div>
      )}
    />
  );
}


/* -------------------------------------------------------------------------- */

/**
 * A run of drives, however they are attached.
 *
 * Shared by a compute device's own disks and by a disk shelf's populated bays:
 * both are `storageSchema`, both feed `totalStorageTb`, and the shelf's had no
 * form at all until now. Duplicating thirty fields to say the same thing twice
 * is how the two would drift apart.
 */
function StorageList({
  title,
  description,
  idPrefix,
  path,
  items,
  onChange,
}: {
  title: string;
  description: string;
  idPrefix: string;
  /** Where the list sits in the specs: `storage`, or a shelf's `populated`. */
  path: "storage" | "populated";
  items: Storage[];
  onChange: (items: Storage[]) => void;
}) {
  const { at } = useSpecErrors();
  return (
      <ListSection
        title={title}
        description={description}
        path={path}
        items={items}
        addLabel="Add drives"
        onAdd={() => onChange([...items, {}])}
        onRemove={(i) => onChange(items.filter((_, n) => n !== i))}
        render={(entry, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <Field
              label="Label"
              htmlFor={`${idPrefix}-label-${i}`}
              error={at(`${path}.${i}.label`)}
            >
              <Input
                id={`${idPrefix}-label-${i}`}
                value={entry.label ?? ""}
                placeholder="Front bays"
                onChange={(e) => {
                  const next = [...items];
                  next[i] = { ...entry, label: e.target.value };
                  onChange(next);
                }}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Count"
                htmlFor={`${idPrefix}-count-${i}`}
                error={at(`${path}.${i}.count`)}
              >
                <Input
                  id={`${idPrefix}-count-${i}`}
                  type="number"
                  min={1}
                  mono
                  value={entry.count ?? ""}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...entry, count: num(e.target.value) };
                    onChange(next);
                  }}
                />
              </Field>
              <Field
                label="TB each"
                htmlFor={`${idPrefix}-cap-${i}`}
                error={at(`${path}.${i}.capacityTb`)}
              >
                <Input
                  id={`${idPrefix}-cap-${i}`}
                  type="number"
                  step="0.1"
                  mono
                  value={entry.capacityTb ?? ""}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...entry, capacityTb: num(e.target.value) };
                    onChange(next);
                  }}
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field
                label="Protocol"
                htmlFor={`${idPrefix}-proto-${i}`}
                error={at(`${path}.${i}.protocol`)}
              >
                <Select
                  id={`${idPrefix}-proto-${i}`}
                  value={entry.protocol ?? ""}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = {
                      ...entry,
                      protocol: (e.target.value ||
                        undefined) as (typeof STORAGE_PROTOCOLS)[number],
                    };
                    onChange(next);
                  }}
                >
                  <option value="">—</option>
                  {STORAGE_PROTOCOLS.map((p) => (
                    <option key={p} value={p}>
                      {p.toUpperCase()}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Medium"
                htmlFor={`${idPrefix}-med-${i}`}
                error={at(`${path}.${i}.medium`)}
              >
                <Select
                  id={`${idPrefix}-med-${i}`}
                  value={entry.medium ?? ""}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = {
                      ...entry,
                      medium: (e.target.value ||
                        undefined) as (typeof STORAGE_MEDIA)[number],
                    };
                    onChange(next);
                  }}
                >
                  <option value="">—</option>
                  {STORAGE_MEDIA.map((m) => (
                    <option key={m} value={m}>
                      {m.toUpperCase()}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Form factor"
                htmlFor={`${idPrefix}-ff-${i}`}
                error={at(`${path}.${i}.formFactor`)}
              >
                <Select
                  id={`${idPrefix}-ff-${i}`}
                  value={entry.formFactor ?? ""}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = {
                      ...entry,
                      formFactor: (e.target.value ||
                        undefined) as (typeof STORAGE_FORM_FACTORS)[number],
                    };
                    onChange(next);
                  }}
                >
                  <option value="">—</option>
                  {STORAGE_FORM_FACTORS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Model"
                htmlFor={`${idPrefix}-model-${i}`}
                error={at(`${path}.${i}.model`)}
              >
                <Input
                  id={`${idPrefix}-model-${i}`}
                  value={entry.model ?? ""}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...entry, model: e.target.value };
                    onChange(next);
                  }}
                />
              </Field>
              <Field
                label="Arrangement"
                htmlFor={`${idPrefix}-arr-${i}`}
                error={at(`${path}.${i}.arrangement`)}
              >
                <Input
                  id={`${idPrefix}-arr-${i}`}
                  value={entry.arrangement ?? ""}
                  placeholder="RAIDZ2"
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...entry, arrangement: e.target.value };
                    onChange(next);
                  }}
                />
              </Field>
            </div>
          </div>
        )}
      />
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The five kinds below used to share a reflective key/value fallback, which
 * could only edit keys that were already on the object. Since `emptySpecs`
 * returns a bare `{ kind }` for most of them, a UPS created by hand offered
 * nothing at all to fill in — while `DetailPanel` had a labelled section for
 * every one of them, waiting for values no form could produce.
 */

function UpsSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "ups" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup
        title="Capacity"
        description="VA is what the label says; watts is what it will actually carry. Both are worth recording — the ratio is the unit's power factor."
      >
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="VA rating"
            htmlFor="ups-va"
            error={at("capacityVa")}
          >
            <Input
              id="ups-va"
              type="number"
              mono
              value={specs.capacityVa ?? ""}
              onChange={(e) => set({ capacityVa: num(e.target.value) })}
            />
          </Field>
          <Field
            label="Watts"
            htmlFor="ups-w"
            error={at("capacityW")}
          >
            <Input
              id="ups-w"
              type="number"
              mono
              value={specs.capacityW ?? ""}
              onChange={(e) => set({ capacityW: num(e.target.value) })}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Topology"
            htmlFor="ups-topology"
            error={at("topology")}
          >
            <Select
              id="ups-topology"
              value={specs.topology ?? ""}
              onChange={(e) =>
                set({
                  topology: (e.target.value || undefined) as typeof specs.topology,
                })
              }
            >
              <option value="">—</option>
              <option value="standby">Standby</option>
              <option value="line-interactive">Line-interactive</option>
              <option value="online">Online / double conversion</option>
            </Select>
          </Field>
          <Field
            label="Outlets"
            htmlFor="ups-outlets"
            error={at("outletCount")}
          >
            <Input
              id="ups-outlets"
              type="number"
              mono
              value={specs.outletCount ?? ""}
              onChange={(e) => set({ outletCount: num(e.target.value) })}
            />
          </Field>
        </div>
      </FieldGroup>

      <FieldGroup
        title="Batteries"
        description="When they went in matters more than anything else here: a UPS with tired batteries fails at the one moment it is needed."
      >
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Battery count"
            htmlFor="ups-batteries"
            error={at("batteryCount")}
          >
            <Input
              id="ups-batteries"
              type="number"
              mono
              value={specs.batteryCount ?? ""}
              onChange={(e) => set({ batteryCount: num(e.target.value) })}
            />
          </Field>
          <Field
            label="Installed"
            htmlFor="ups-battery-date"
            hint="Roughly is fine."
            error={at("batteryInstalledAt")}
          >
            <Input
              id="ups-battery-date"
              value={specs.batteryInstalledAt ?? ""}
              placeholder="March 2024"
              onChange={(e) =>
                set({ batteryInstalledAt: e.target.value || undefined })
              }
            />
          </Field>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={specs.networkCard ?? false}
            onChange={(e) => set({ networkCard: e.target.checked })}
          />
          Network management card
        </label>
      </FieldGroup>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function PatchPanelSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "patch-panel" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();
  const keystones = specs.keystones ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="Panel">
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Style"
            htmlFor="pp-style"
            error={at("style")}
          >
            <Select
              id="pp-style"
              value={specs.style}
              onChange={(e) =>
                set({ style: e.target.value as typeof specs.style })
              }
            >
              <option value="fixed">Fixed</option>
              <option value="keystone">Keystone</option>
              <option value="fiber">Fibre</option>
            </Select>
          </Field>
          <Field
            label="Positions"
            htmlFor="pp-count"
            error={at("portCount")}
          >
            <Input
              id="pp-count"
              type="number"
              mono
              value={specs.portCount ?? ""}
              onChange={(e) => set({ portCount: num(e.target.value) })}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Connector"
            htmlFor="pp-kind"
            error={at("portKind")}
          >
            <Select
              id="pp-kind"
              value={specs.portKind ?? ""}
              onChange={(e) =>
                set({
                  portKind: (e.target.value || undefined) as typeof specs.portKind,
                })
              }
            >
              <option value="">—</option>
              {PORT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {kind}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Category"
            htmlFor="pp-category"
            hint="Cat6, Cat6a, OS2…"
            error={at("category")}
          >
            <Input
              id="pp-category"
              value={specs.category ?? ""}
              onChange={(e) => set({ category: e.target.value || undefined })}
            />
          </Field>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={specs.shielded ?? false}
            onChange={(e) => set({ shielded: e.target.checked })}
          />
          Shielded
        </label>
      </FieldGroup>

      {/* The whole point of a keystone panel is that every position can be
          something different, so this is the one list that is worth filling in
          position by position. The viewer has always drawn this grid; until now
          nothing could put anything in it. */}
      <ListSection
        title="Keystone positions"
        description="Only worth filling in for a keystone panel, where each position is whatever you put in it."
        path="keystones"
        items={keystones}
        addLabel="Add position"
        onAdd={() =>
          set({
            keystones: [
              ...keystones,
              { position: keystones.length + 1, label: "", destination: "" },
            ],
          })
        }
        onRemove={(i) =>
          set({ keystones: keystones.filter((_, n) => n !== i) })
        }
        render={(stone, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Position"
                htmlFor={`ks-pos-${i}`}
                error={at(`keystones.${i}.position`)}
              >
                <Input
                  id={`ks-pos-${i}`}
                  type="number"
                  min={1}
                  mono
                  value={stone.position}
                  onChange={(e) => {
                    const next = [...keystones];
                    next[i] = { ...stone, position: num(e.target.value) ?? 1 };
                    set({ keystones: next });
                  }}
                />
              </Field>
              <Field
                label="Connector"
                htmlFor={`ks-kind-${i}`}
                error={at(`keystones.${i}.kind`)}
              >
                <Select
                  id={`ks-kind-${i}`}
                  value={stone.kind ?? ""}
                  onChange={(e) => {
                    const next = [...keystones];
                    next[i] = {
                      ...stone,
                      kind: (e.target.value || undefined) as typeof stone.kind,
                    };
                    set({ keystones: next });
                  }}
                >
                  <option value="">—</option>
                  {PORT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Label"
                htmlFor={`ks-label-${i}`}
                error={at(`keystones.${i}.label`)}
              >
                <Input
                  id={`ks-label-${i}`}
                  value={stone.label ?? ""}
                  placeholder="Office"
                  onChange={(e) => {
                    const next = [...keystones];
                    next[i] = { ...stone, label: e.target.value };
                    set({ keystones: next });
                  }}
                />
              </Field>
              <Field
                label="Goes to"
                htmlFor={`ks-dest-${i}`}
                hint="The other end of the run."
                error={at(`keystones.${i}.destination`)}
              >
                <Input
                  id={`ks-dest-${i}`}
                  value={stone.destination ?? ""}
                  placeholder="Wall plate, study"
                  onChange={(e) => {
                    const next = [...keystones];
                    next[i] = { ...stone, destination: e.target.value };
                    set({ keystones: next });
                  }}
                />
              </Field>
            </div>
          </div>
        )}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function ShelfSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "shelf" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();

  return (
    <FieldGroup
      title="Shelf"
      description="What it is and what it will hold."
    >
      <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
        <input
          type="checkbox"
          // Absent means shared, so only an explicit "no" unticks it.
          checked={specs.sharesUnit !== false}
          onChange={(e) => set({ sharesUnit: e.target.checked })}
        />
        Shares its unit with contents
      </label>
      <p className="-mt-1 text-[11px] text-ink-muted">
        {specs.sharesUnit !== false
          ? "Contents stand inside the shelf's unit."
          : "The shelf takes a unit; contents sit above it."}
      </p>
      <Field
        label="Style"
        htmlFor="sh-style"
        error={at("style")}
      >
        <Select
          id="sh-style"
          value={specs.style ?? ""}
          onChange={(e) =>
            set({ style: (e.target.value || undefined) as typeof specs.style })
          }
        >
          <option value="">—</option>
          <option value="cantilever">Cantilever</option>
          <option value="sliding">Sliding</option>
          <option value="fixed">Fixed</option>
          <option value="vented">Vented</option>
          <option value="keyboard">Keyboard</option>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Depth (mm)"
          htmlFor="sh-depth"
          error={at("depthMm")}
        >
          <Input
            id="sh-depth"
            type="number"
            mono
            value={specs.depthMm ?? ""}
            onChange={(e) => set({ depthMm: num(e.target.value) })}
          />
        </Field>
        <Field
          label="Max load (kg)"
          htmlFor="sh-load"
          error={at("maxLoadKg")}
        >
          <Input
            id="sh-load"
            type="number"
            step="0.5"
            mono
            value={specs.maxLoadKg ?? ""}
            onChange={(e) => set({ maxLoadKg: num(e.target.value) })}
          />
        </Field>
      </div>
    </FieldGroup>
  );
}

/* -------------------------------------------------------------------------- */

function MonitorSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "monitor" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();

  return (
    <FieldGroup title="Display">
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Size (inches)"
          htmlFor="mon-size"
          error={at("sizeInches")}
        >
          <Input
            id="mon-size"
            type="number"
            step="0.1"
            mono
            value={specs.sizeInches ?? ""}
            onChange={(e) => set({ sizeInches: num(e.target.value) })}
          />
        </Field>
        <Field
          label="Resolution"
          htmlFor="mon-res"
          error={at("resolution")}
        >
          <Input
            id="mon-res"
            value={specs.resolution ?? ""}
            placeholder="1920x1080"
            onChange={(e) => set({ resolution: e.target.value || undefined })}
          />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field
          label="Refresh (Hz)"
          htmlFor="mon-hz"
          error={at("refreshHz")}
        >
          <Input
            id="mon-hz"
            type="number"
            mono
            value={specs.refreshHz ?? ""}
            onChange={(e) => set({ refreshHz: num(e.target.value) })}
          />
        </Field>
        <Field
          label="Panel"
          htmlFor="mon-panel"
          error={at("panelType")}
        >
          <Input
            id="mon-panel"
            value={specs.panelType ?? ""}
            placeholder="IPS"
            onChange={(e) => set({ panelType: e.target.value || undefined })}
          />
        </Field>
        <Field
          label="Mounting"
          htmlFor="mon-mount"
          error={at("mount")}
        >
          <Select
            id="mon-mount"
            value={specs.mount ?? ""}
            onChange={(e) =>
              set({ mount: (e.target.value || undefined) as typeof specs.mount })
            }
          >
            <option value="">—</option>
            <option value="rack">In the rack</option>
            <option value="on-top">On top of the rack</option>
            <option value="vesa">VESA arm</option>
            <option value="desk">On a desk</option>
            <option value="wall">On a wall</option>
          </Select>
        </Field>
      </div>
      <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
        <input
          type="checkbox"
          checked={specs.touchscreen ?? false}
          onChange={(e) => set({ touchscreen: e.target.checked })}
        />
        Touchscreen
      </label>
    </FieldGroup>
  );
}

/* -------------------------------------------------------------------------- */

function KvmSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "kvm" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  const { at } = useSpecErrors();

  return (
    <FieldGroup
      title="KVM"
      description="A drawer with a screen in it, a networked board like a PiKVM, or a plain switch between machines."
    >
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Style"
          htmlFor="kvm-style"
          error={at("style")}
        >
          <Select
            id="kvm-style"
            value={specs.style ?? ""}
            onChange={(e) =>
              set({ style: (e.target.value || undefined) as typeof specs.style })
            }
          >
            <option value="">—</option>
            <option value="rack-console">Rack console</option>
            <option value="ip-kvm">IP KVM</option>
            <option value="usb-switch">USB switch</option>
            <option value="kvm-switch">KVM switch</option>
          </Select>
        </Field>
        <Field
          label="Machines it reaches"
          htmlFor="kvm-ports"
          error={at("portCount")}
        >
          <Input
            id="kvm-ports"
            type="number"
            mono
            value={specs.portCount ?? ""}
            onChange={(e) => set({ portCount: num(e.target.value) })}
          />
        </Field>
      </div>
      <Field
        label="Max resolution"
        htmlFor="kvm-res"
        error={at("maxResolution")}
      >
        <Input
          id="kvm-res"
          value={specs.maxResolution ?? ""}
          placeholder="1920x1200"
          onChange={(e) => set({ maxResolution: e.target.value || undefined })}
        />
      </Field>
      <div className="flex gap-4">
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={specs.hasIntegratedDisplay ?? false}
            onChange={(e) => set({ hasIntegratedDisplay: e.target.checked })}
          />
          Built-in screen
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={specs.networked ?? false}
            onChange={(e) => set({ networked: e.target.checked })}
          />
          Reachable over the network
        </label>
      </div>
    </FieldGroup>
  );
}
