import {
  expandPorts,
  type ExpandedPort,
  type PortTemplate,
} from "@/lib/catalog/schema";
import type { DeviceSpecs } from "@/lib/specs/schemas";

/**
 * Port rows that follow a network card.
 *
 * A NIC recorded in a machine's specs says what jacks it has, and those jacks
 * are what cables plug into — so saving the card makes the rows. The rows are
 * tied to the card by id (`<device>-nic-<card>-<n>`) rather than a column,
 * which survives an export and import unchanged because both keep port ids.
 *
 * Only a card that changed is touched. Renaming a port or setting its face in
 * the cabling editor is left alone until the card itself is edited, and even
 * then a port renamed by hand keeps its name.
 */

/** The fields of an existing port row the plan needs. */
export interface ExistingPort {
  id: string;
  label: string;
  kind: string;
  speedMbps: number | null;
  index: number;
}

export interface CardPortPlan {
  create: (ExpandedPort & { id: string })[];
  update: {
    id: string;
    /** Its label as it stands, for naming it in a refusal. */
    label: string;
    kind: string;
    speedMbps: number | null;
    /** Only when the port still carries the name the card gave it. */
    rename?: { label: string; groupLabel: string };
  }[];
  remove: { id: string; label: string }[];
}

export function cardPortId(deviceId: string, cardId: string, index: number): string {
  return `${deviceId}-nic-${cardId}-${index}`;
}

/** Longest card name used as a label prefix, leaving room for " 16". */
const PREFIX_MAX = 36;

/** One port template per NIC that says what its ports are, keyed by card id. */
export function cardTemplates(specs: DeviceSpecs | null): Map<string, PortTemplate> {
  const out = new Map<string, PortTemplate>();
  if (specs?.kind !== "compute") return out;

  let nth = 0;
  for (const card of specs.pcie ?? []) {
    if (card.kind !== "nic") continue;
    nth++;
    if (!card.id || !card.portKind || !card.portCount) continue;
    const prefix = card.name?.trim().slice(0, PREFIX_MAX) || `NIC ${nth}`;
    out.set(card.id, {
      labelPrefix: prefix,
      kind: card.portKind,
      count: card.portCount,
      speedMbps: card.portSpeedMbps,
      face: "rear",
      groupLabel: prefix,
    });
  }
  return out;
}

function sameTemplate(a: PortTemplate, b: PortTemplate): boolean {
  return (
    a.labelPrefix === b.labelPrefix &&
    a.kind === b.kind &&
    a.count === b.count &&
    (a.speedMbps ?? null) === (b.speedMbps ?? null)
  );
}

export function planCardPorts({
  deviceId,
  before,
  after,
  existing,
}: {
  deviceId: string;
  /** The specs as stored, or null for a device being created. */
  before: DeviceSpecs | null;
  after: DeviceSpecs;
  existing: readonly ExistingPort[];
}): CardPortPlan {
  const was = cardTemplates(before);
  const now = cardTemplates(after);
  const byId = new Map(existing.map((port) => [port.id, port]));
  let nextIndex = existing.reduce((max, port) => Math.max(max, port.index + 1), 0);

  const plan: CardPortPlan = { create: [], update: [], remove: [] };

  for (const cardId of new Set([...was.keys(), ...now.keys()])) {
    const oldTemplate = was.get(cardId);
    const newTemplate = now.get(cardId);
    if (oldTemplate && newTemplate && sameTemplate(oldTemplate, newTemplate)) continue;

    // What the card named each port last time, to tell a hand-picked name
    // from one it is free to change.
    const givenName = new Map(
      (oldTemplate ? expandPorts([oldTemplate]) : []).map((port) => [
        cardPortId(deviceId, cardId, port.index),
        port.label,
      ]),
    );

    const wanted = new Set<string>();
    for (const port of newTemplate ? expandPorts([newTemplate]) : []) {
      const id = cardPortId(deviceId, cardId, port.index);
      wanted.add(id);

      const current = byId.get(id);
      if (!current) {
        plan.create.push({ ...port, id, index: nextIndex++ });
        continue;
      }

      const rename =
        current.label === givenName.get(id) && current.label !== port.label
          ? { label: port.label, groupLabel: port.groupLabel }
          : undefined;
      if (current.kind === port.kind && current.speedMbps === port.speedMbps && !rename) {
        continue;
      }
      plan.update.push({
        id,
        label: current.label,
        kind: port.kind,
        speedMbps: port.speedMbps,
        rename,
      });
    }

    const prefix = cardPortId(deviceId, cardId, 0).slice(0, -1);
    for (const port of existing) {
      if (port.id.startsWith(prefix) && !wanted.has(port.id)) {
        plan.remove.push({ id: port.id, label: port.label });
      }
    }
  }

  return plan;
}
