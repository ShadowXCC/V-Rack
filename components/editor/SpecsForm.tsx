"use client";

import * as React from "react";
import {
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
} from "@/lib/specs/common";
import type { DeviceSpecs } from "@/lib/specs/schemas";
import { Button } from "@/components/ui/Button";
import { Field, FieldGroup, Input, Select } from "@/components/ui/Field";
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
}: {
  specs: DeviceSpecs;
  onChange: (specs: DeviceSpecs) => void;
}) {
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
      return <CloudSpecs specs={specs} onChange={onChange} />;
    case "generic":
      return <GenericSpecs specs={specs} onChange={onChange} />;
    default:
      return <SimpleSpecs specs={specs} onChange={onChange} />;
  }
}

/* -------------------------------------------------------------------------- */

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

function ListSection<T>({
  title,
  description,
  items,
  onAdd,
  onRemove,
  addLabel,
  render,
}: {
  title: string;
  description?: string;
  items: T[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  addLabel: string;
  render: (item: T, index: number) => React.ReactNode;
}) {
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
  const cpu = specs.cpu ?? {};
  const ram = specs.ram ?? [];
  const storage = specs.storage ?? [];
  const pcie = specs.pcie ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="CPU">
        <Field label="Model" htmlFor="cpu-name">
          <Input
            id="cpu-name"
            value={cpu.name ?? ""}
            placeholder="Xeon E5-2650 v4"
            onChange={(e) => set({ cpu: { ...cpu, name: e.target.value } })}
          />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Sockets" htmlFor="cpu-count">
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
          <Field label="Cores each" htmlFor="cpu-cores">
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
          <Field label="Threads each" htmlFor="cpu-threads">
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
          <Field label="Base GHz" htmlFor="cpu-base">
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
          <Field label="Boost GHz" htmlFor="cpu-boost">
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
          <Field label="TDP (W)" htmlFor="cpu-tdp">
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
        <Field label="Socket" htmlFor="cpu-socket">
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
        items={ram}
        addLabel="Add memory"
        onAdd={() => set({ ram: [...ram, {}] })}
        onRemove={(i) => set({ ram: ram.filter((_, n) => n !== i) })}
        render={(module, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Modules" htmlFor={`ram-count-${i}`}>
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
              <Field label="GB each" htmlFor={`ram-size-${i}`}>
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
              <Field label="Type" htmlFor={`ram-type-${i}`}>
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
              <Field label="MT/s" htmlFor={`ram-speed-${i}`}>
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
              <Field label="Channels" htmlFor={`ram-ch-${i}`}>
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
            <Field label="Part number" htmlFor={`ram-pn-${i}`}>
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

      <ListSection
        title={`Storage${totalStorageTb(storage) ? ` · ${totalStorageTb(storage).toFixed(1)} TB` : ""}`}
        description="Group drives that are the same — twelve identical disks are one entry, not twelve."
        items={storage}
        addLabel="Add drives"
        onAdd={() => set({ storage: [...storage, {}] })}
        onRemove={(i) => set({ storage: storage.filter((_, n) => n !== i) })}
        render={(entry, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <Field label="Label" htmlFor={`st-label-${i}`}>
              <Input
                id={`st-label-${i}`}
                value={entry.label ?? ""}
                placeholder="Front bays"
                onChange={(e) => {
                  const next = [...storage];
                  next[i] = { ...entry, label: e.target.value };
                  set({ storage: next });
                }}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Count" htmlFor={`st-count-${i}`}>
                <Input
                  id={`st-count-${i}`}
                  type="number"
                  min={1}
                  mono
                  value={entry.count ?? ""}
                  onChange={(e) => {
                    const next = [...storage];
                    next[i] = { ...entry, count: num(e.target.value) };
                    set({ storage: next });
                  }}
                />
              </Field>
              <Field label="TB each" htmlFor={`st-cap-${i}`}>
                <Input
                  id={`st-cap-${i}`}
                  type="number"
                  step="0.1"
                  mono
                  value={entry.capacityTb ?? ""}
                  onChange={(e) => {
                    const next = [...storage];
                    next[i] = { ...entry, capacityTb: num(e.target.value) };
                    set({ storage: next });
                  }}
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Protocol" htmlFor={`st-proto-${i}`}>
                <Select
                  id={`st-proto-${i}`}
                  value={entry.protocol ?? ""}
                  onChange={(e) => {
                    const next = [...storage];
                    next[i] = {
                      ...entry,
                      protocol: (e.target.value ||
                        undefined) as (typeof STORAGE_PROTOCOLS)[number],
                    };
                    set({ storage: next });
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
              <Field label="Medium" htmlFor={`st-med-${i}`}>
                <Select
                  id={`st-med-${i}`}
                  value={entry.medium ?? ""}
                  onChange={(e) => {
                    const next = [...storage];
                    next[i] = {
                      ...entry,
                      medium: (e.target.value ||
                        undefined) as (typeof STORAGE_MEDIA)[number],
                    };
                    set({ storage: next });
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
              <Field label="Form factor" htmlFor={`st-ff-${i}`}>
                <Select
                  id={`st-ff-${i}`}
                  value={entry.formFactor ?? ""}
                  onChange={(e) => {
                    const next = [...storage];
                    next[i] = {
                      ...entry,
                      formFactor: (e.target.value ||
                        undefined) as (typeof STORAGE_FORM_FACTORS)[number],
                    };
                    set({ storage: next });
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
              <Field label="Model" htmlFor={`st-model-${i}`}>
                <Input
                  id={`st-model-${i}`}
                  value={entry.model ?? ""}
                  onChange={(e) => {
                    const next = [...storage];
                    next[i] = { ...entry, model: e.target.value };
                    set({ storage: next });
                  }}
                />
              </Field>
              <Field label="Arrangement" htmlFor={`st-arr-${i}`}>
                <Input
                  id={`st-arr-${i}`}
                  value={entry.arrangement ?? ""}
                  placeholder="RAIDZ2"
                  onChange={(e) => {
                    const next = [...storage];
                    next[i] = { ...entry, arrangement: e.target.value };
                    set({ storage: next });
                  }}
                />
              </Field>
            </div>
          </div>
        )}
      />

      <ListSection
        title="Expansion cards"
        description="Bandwidth is worked out from the generation and lane count, so it can never disagree with them."
        items={pcie}
        addLabel="Add card"
        onAdd={() => set({ pcie: [...pcie, {}] })}
        onRemove={(i) => set({ pcie: pcie.filter((_, n) => n !== i) })}
        render={(card, i) => {
          const bandwidth = pcieBandwidthGbps(card);
          return (
            <div className="flex flex-col gap-3 pr-6">
              <Field label="Card" htmlFor={`pcie-name-${i}`}>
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
                <Field label="Kind" htmlFor={`pcie-kind-${i}`}>
                  <Select
                    id={`pcie-kind-${i}`}
                    value={card.kind ?? ""}
                    onChange={(e) => {
                      const next = [...pcie];
                      next[i] = {
                        ...card,
                        kind: (e.target.value ||
                          undefined) as (typeof PCIE_CARD_KINDS)[number],
                      };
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
                <Field label="PCIe gen" htmlFor={`pcie-gen-${i}`}>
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
                <Field label="Lanes" htmlFor={`pcie-lanes-${i}`}>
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
              <Field label="VRAM (GB)" htmlFor={`pcie-vram-${i}`}>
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
            </div>
          );
        }}
      />

      <FieldGroup title="Build">
        <Field label="Motherboard" htmlFor="mb">
          <Input
            id="mb"
            value={specs.motherboard ?? ""}
            onChange={(e) => set({ motherboard: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="PSU wattage" htmlFor="psu-w">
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
          <Field label="PSU count" htmlFor="psu-c">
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
        <Field label="PSU model" htmlFor="psu-n">
          <Input
            id="psu-n"
            value={specs.psu?.name ?? ""}
            onChange={(e) => set({ psu: { ...specs.psu, name: e.target.value } })}
          />
        </Field>
        <Field label="CPU cooler" htmlFor="cooler">
          <Input
            id="cooler"
            value={specs.cooler?.name ?? ""}
            placeholder="Noctua NH-D15"
            onChange={(e) =>
              set({ cooler: { ...specs.cooler, name: e.target.value } })
            }
          />
        </Field>
        <Field label="Management controller" htmlFor="bmc">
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
  const groups = specs.ports ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="Capability">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Management" htmlFor="net-managed">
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
          <Field label="PoE budget (W)" htmlFor="net-poe">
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
          <Field label="Switching capacity (Gbps)" htmlFor="net-cap">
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
          <Field label="Antennas" htmlFor="net-antennas">
            <Input
              id="net-antennas"
              type="number"
              min={0}
              mono
              value={specs.antennaCount ?? ""}
              onChange={(e) => set({ antennaCount: num(e.target.value) })}
            />
          </Field>
        </div>
        <Field label="Firmware" htmlFor="net-fw">
          <Input
            id="net-fw"
            value={specs.firmware ?? ""}
            onChange={(e) => set({ firmware: e.target.value })}
          />
        </Field>
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={specs.fanless ?? false}
            onChange={(e) => set({ fanless: e.target.checked })}
          />
          Fanless
        </label>
      </FieldGroup>

      <ListSection
        title="Port groups"
        description="How the datasheet describes it — a run of identical ports. Individual ports for cabling are managed separately."
        items={groups}
        addLabel="Add group"
        onAdd={() =>
          set({ ports: [...groups, { kind: "rj45", count: 8, label: "" }] })
        }
        onRemove={(i) => set({ ports: groups.filter((_, n) => n !== i) })}
        render={(group, i) => (
          <div className="flex flex-col gap-3 pr-6">
            <Field label="Label" htmlFor={`pg-label-${i}`}>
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
              <Field label="Count" htmlFor={`pg-count-${i}`}>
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
              <Field label="Speed (Mbps)" htmlFor={`pg-speed-${i}`}>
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
              <Field label="Connector" htmlFor={`pg-kind-${i}`}>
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
              <Field label="PoE" htmlFor={`pg-poe-${i}`}>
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
  const circuits = specs.circuits ?? [];

  return (
    <div className="flex flex-col gap-6">
      <FieldGroup title="Unit">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Style" htmlFor="pdu-style">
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
          <Field label="Input voltage" htmlFor="pdu-v">
            <Input
              id="pdu-v"
              type="number"
              mono
              value={specs.inputVoltage ?? ""}
              onChange={(e) => set({ inputVoltage: num(e.target.value) })}
            />
          </Field>
        </div>
      </FieldGroup>

      <ListSection
        title="Circuits"
        description="Each breaker separately — this is what lets the power view warn you before a circuit trips, rather than after."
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
            <Field label="Label" htmlFor={`c-label-${i}`}>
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
              <Field label="Amp rating" htmlFor={`c-amp-${i}`}>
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
              <Field label="Outlets" htmlFor={`c-out-${i}`}>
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
  return (
    <FieldGroup title="Disk shelf">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bays" htmlFor="ds-bays">
          <Input
            id="ds-bays"
            type="number"
            mono
            value={specs.bayCount ?? ""}
            onChange={(e) => set({ bayCount: num(e.target.value) })}
          />
        </Field>
        <Field label="Bay size" htmlFor="ds-ff">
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
      <Field label="Interface" htmlFor="ds-int">
        <Input
          id="ds-int"
          value={specs.interface ?? ""}
          placeholder="6Gb SAS"
          onChange={(e) => set({ interface: e.target.value })}
        />
      </Field>
      <Field label="Expander modules" htmlFor="ds-em">
        <Input
          id="ds-em"
          type="number"
          mono
          value={specs.expanderModules ?? ""}
          onChange={(e) => set({ expanderModules: num(e.target.value) })}
        />
      </Field>
    </FieldGroup>
  );
}

function CloudSpecs({
  specs,
  onChange,
}: {
  specs: Extract<DeviceSpecs, { kind: "cloud" }>;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const set = useSetter(specs, onChange);
  return (
    <FieldGroup title="Cloud service">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Provider" htmlFor="cl-prov">
          <Input
            id="cl-prov"
            value={specs.provider ?? ""}
            onChange={(e) => set({ provider: e.target.value })}
          />
        </Field>
        <Field label="Region" htmlFor="cl-reg">
          <Input
            id="cl-reg"
            value={specs.region ?? ""}
            onChange={(e) => set({ region: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Plan" htmlFor="cl-plan">
        <Input
          id="cl-plan"
          value={specs.plan ?? ""}
          onChange={(e) => set({ plan: e.target.value })}
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="vCPU" htmlFor="cl-cpu">
          <Input
            id="cl-cpu"
            type="number"
            mono
            value={specs.vcpu ?? ""}
            onChange={(e) => set({ vcpu: num(e.target.value) })}
          />
        </Field>
        <Field label="RAM (GB)" htmlFor="cl-ram">
          <Input
            id="cl-ram"
            type="number"
            mono
            value={specs.ramGb ?? ""}
            onChange={(e) => set({ ramGb: num(e.target.value) })}
          />
        </Field>
        <Field label="Disk (GB)" htmlFor="cl-disk">
          <Input
            id="cl-disk"
            type="number"
            mono
            value={specs.storageGb ?? ""}
            onChange={(e) => set({ storageGb: num(e.target.value) })}
          />
        </Field>
      </div>
      <Field label="Monthly cost (cents)" htmlFor="cl-cost">
        <Input
          id="cl-cost"
          type="number"
          mono
          value={specs.monthlyCostCents ?? ""}
          onChange={(e) => set({ monthlyCostCents: num(e.target.value) })}
        />
      </Field>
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
  const fields = specs.fields ?? [];

  return (
    <ListSection
      title="Custom fields"
      description="Anything the catalogue does not model. These show on the device's public panel exactly as written."
      items={fields}
      addLabel="Add field"
      onAdd={() => set({ fields: [...fields, { label: "", value: "" }] })}
      onRemove={(i) => set({ fields: fields.filter((_, n) => n !== i) })}
      render={(field, i) => (
        <div className="grid grid-cols-2 gap-3 pr-6">
          <Field label="Label" htmlFor={`gf-l-${i}`}>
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
          <Field label="Value" htmlFor={`gf-v-${i}`}>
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

/** Smaller spec kinds share a compact key/value form. */
function SimpleSpecs({
  specs,
  onChange,
}: {
  specs: DeviceSpecs;
  onChange: (specs: DeviceSpecs) => void;
}) {
  const entries = Object.entries(specs).filter(([key]) => key !== "kind");

  return (
    <FieldGroup
      title="Specification"
      description="Fields for this kind of device."
    >
      {entries.length === 0 && (
        <p className="text-xs text-ink-muted">
          Nothing to configure for this type yet.
        </p>
      )}
      {entries.map(([key, value]) => {
        if (typeof value === "object" && value !== null) return null;
        const isNumber = typeof value === "number";
        return (
          <Field key={key} label={humanise(key)} htmlFor={`s-${key}`}>
            {typeof value === "boolean" ? (
              <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={value}
                  onChange={(e) =>
                    onChange({ ...specs, [key]: e.target.checked } as DeviceSpecs)
                  }
                />
                Yes
              </label>
            ) : (
              <Input
                id={`s-${key}`}
                type={isNumber ? "number" : "text"}
                mono={isNumber}
                value={value === undefined ? "" : String(value)}
                onChange={(e) =>
                  onChange({
                    ...specs,
                    [key]: isNumber ? num(e.target.value) : e.target.value,
                  } as DeviceSpecs)
                }
              />
            )}
          </Field>
        );
      })}
    </FieldGroup>
  );
}

function humanise(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}
