import { cableCategory, portKindDef } from "@/lib/specs/cabling";
import { POE_PORT_WATTS } from "@/lib/specs/common";
import { deviceType } from "@/lib/specs/deviceTypes";
import type { Lab, LabDevice } from "./types";
import { flattenDevices } from "./types";

/**
 * Power budget.
 *
 * Draw rolls up the way it does in the room: a device's watts follow its power
 * cable to a PDU outlet, outlets belong to a circuit, and a circuit has a
 * breaker. That last step is the one worth having — a rack whose total looks
 * fine can still have one 15A circuit sitting at 90%.
 */

/** Continuous loads are limited to 80% of a breaker's rating. */
export const CONTINUOUS_LOAD_FACTOR = 0.8;

const DEFAULT_VOLTAGE = 120;

export interface CircuitLoad {
  label: string;
  ampRating: number;
  voltage: number;
  /** Derated capacity a continuous load may occupy. */
  capacityW: number;
  idleW: number;
  maxW: number;
  deviceIds: string[];
  utilization: number;
  status: "ok" | "warning" | "over";
}

export interface PduLoad {
  deviceId: string;
  name: string;
  rackId: string | null;
  circuits: CircuitLoad[];
  idleW: number;
  maxW: number;
  /** Devices cabled to this PDU that fall outside any declared circuit. */
  unassignedDeviceIds: string[];
}

/**
 * What a switch has promised its PoE ports against what it can deliver.
 *
 * `poeBudgetW` has been editable and displayed from the start, and
 * `POE_PORT_WATTS` — "watts a switch must budget per port for each PoE
 * standard" — had no readers at all, so a budget could be recorded and never
 * checked against the ports drawing on it.
 */
export interface PoeLoad {
  deviceId: string;
  name: string;
  /** What the switch says it can supply. */
  budgetW: number;
  /** What its PoE ports would draw if every one of them was in use. */
  demandW: number;
  /** Ports with a PoE mode set. */
  portCount: number;
  status: "ok" | "warning" | "over";
}

export interface PowerReport {
  idleW: number;
  maxW: number;
  monthlyKwh: number;
  monthlyCost: number;
  yearlyCost: number;
  currency: string;
  perRack: Record<string, { idleW: number; maxW: number }>;
  pdus: PduLoad[];
  /** Devices that draw power but have no power cable recorded. */
  unpoweredDeviceIds: string[];
  /** Devices with no power figures at all, so the total is an undercount. */
  unknownDrawDeviceIds: string[];
  /** Switches with a PoE budget, and what their ports ask of it. */
  poe: PoeLoad[];
  warnings: string[];
}

function deviceDraw(device: LabDevice): { idle: number; max: number } | null {
  // A figure left on a shelf by an old edit or an import is not a load.
  if (!deviceType(device.typeSlug).drawsPower) return null;
  if (device.powerIdleW == null && device.powerMaxW == null) return null;
  const idle = device.powerIdleW ?? device.powerMaxW ?? 0;
  const max = device.powerMaxW ?? device.powerIdleW ?? 0;
  return { idle, max };
}

export function computePower(lab: Lab): PowerReport {
  const devices = flattenDevices(lab);
  const byId = new Map(devices.map((d) => [d.id, d]));

  let idleW = 0;
  let maxW = 0;
  const perRack: Record<string, { idleW: number; maxW: number }> = {};
  const unknownDrawDeviceIds: string[] = [];

  for (const device of devices) {
    if (!deviceType(device.typeSlug).drawsPower) continue;
    const draw = deviceDraw(device);
    if (!draw) {
      // A PDU's own draw is a rounding error next to what it feeds, so a
      // missing figure there is not worth flagging.
      if (device.typeSlug !== "pdu") unknownDrawDeviceIds.push(device.id);
      continue;
    }
    idleW += draw.idle;
    maxW += draw.max;

    const rackId = device.rackId ?? "unracked";
    const bucket = perRack[rackId] ?? { idleW: 0, maxW: 0 };
    bucket.idleW += draw.idle;
    bucket.maxW += draw.max;
    perRack[rackId] = bucket;
  }

  /* Which device is plugged into which PDU, following power cables only. */
  const portOwner = new Map<string, string>();
  for (const device of devices) {
    for (const port of device.ports) portOwner.set(port.id, device.id);
  }

  const pduIds = new Set(
    devices.filter((d) => d.typeSlug === "pdu").map((d) => d.id),
  );

  /** pduId -> portId -> device drawing from it */
  const feedsByPdu = new Map<string, { portId: string; deviceId: string }[]>();
  const poweredDevices = new Set<string>();

  for (const cable of lab.cables) {
    // A cord or a brick: either way the device draws through that outlet.
    if (cableCategory(cable.medium) !== "power") continue;
    const aDevice = cable.a.deviceId;
    const bDevice = cable.b.deviceId;

    const aIsPdu = pduIds.has(aDevice);
    const bIsPdu = pduIds.has(bDevice);
    if (aIsPdu === bIsPdu) continue; // PDU-to-PDU or neither: nothing to bill

    // A cord into the PDU's own inlet is its supply, not something it feeds.
    const pduEnd = aIsPdu ? cable.a : cable.b;
    if (portKindDef(pduEnd.portKind).family !== "outlet") continue;

    const pduId = aIsPdu ? aDevice : bDevice;
    const outletPortId = aIsPdu ? cable.a.portId : cable.b.portId;
    const loadId = aIsPdu ? bDevice : aDevice;

    const list = feedsByPdu.get(pduId) ?? [];
    list.push({ portId: outletPortId, deviceId: loadId });
    feedsByPdu.set(pduId, list);
    poweredDevices.add(loadId);
  }

  const warnings: string[] = [];

  const pdus: PduLoad[] = devices
    .filter((d) => d.typeSlug === "pdu")
    .map((pdu) => {
      const spec = pdu.specs.kind === "pdu" ? pdu.specs : null;
      const voltage = spec?.inputVoltage ?? DEFAULT_VOLTAGE;
      const feeds = feedsByPdu.get(pdu.id) ?? [];

      // Outlets are assigned to circuits in port order, which is how a real
      // PDU is labelled: outlets 1-8 on breaker A, 9-16 on breaker B.
      const outletPorts = pdu.ports
        .slice()
        .sort((a, b) => a.index - b.index)
        .map((p) => p.id);

      const circuitDefs = spec?.circuits ?? [];
      const circuits: CircuitLoad[] = [];
      const assigned = new Set<string>();
      let cursor = 0;

      for (const [i, def] of circuitDefs.entries()) {
        const slice = outletPorts.slice(cursor, cursor + def.outletCount);
        cursor += def.outletCount;

        const deviceIds = feeds
          .filter((f) => slice.includes(f.portId))
          .map((f) => f.deviceId);
        deviceIds.forEach((id) => assigned.add(id));

        let circuitIdle = 0;
        let circuitMax = 0;
        for (const id of deviceIds) {
          const draw = deviceDraw(byId.get(id)!);
          if (!draw) continue;
          circuitIdle += draw.idle;
          circuitMax += draw.max;
        }

        const capacityW = def.ampRating * voltage * CONTINUOUS_LOAD_FACTOR;
        const utilization = capacityW > 0 ? circuitMax / capacityW : 0;
        const status: CircuitLoad["status"] =
          utilization > 1 ? "over" : utilization > 0.8 ? "warning" : "ok";

        if (status !== "ok") {
          warnings.push(
            `${pdu.name} — ${def.label || `circuit ${i + 1}`} is at ${Math.round(
              utilization * 100,
            )}% of its derated ${def.ampRating}A capacity.`,
          );
        }

        circuits.push({
          label: def.label || `Circuit ${i + 1}`,
          ampRating: def.ampRating,
          voltage,
          capacityW,
          idleW: circuitIdle,
          maxW: circuitMax,
          deviceIds,
          utilization,
          status,
        });
      }

      const pduIdle = circuits.reduce((s, c) => s + c.idleW, 0);
      const pduMax = circuits.reduce((s, c) => s + c.maxW, 0);

      return {
        deviceId: pdu.id,
        name: pdu.name,
        rackId: pdu.rackId,
        circuits,
        idleW: pduIdle,
        maxW: pduMax,
        unassignedDeviceIds: feeds
          .map((f) => f.deviceId)
          .filter((id) => !assigned.has(id)),
      };
    });

  const unpoweredDeviceIds = devices
    .filter(
      (d) =>
        deviceType(d.typeSlug).drawsPower &&
        d.typeSlug !== "pdu" &&
        // A HAT has no power cable and never will — it draws through the board
        // it is bolted to, whose own cable is already accounted for. Flagging
        // one as unpowered would be a warning nobody can ever clear. A device
        // merely sitting on a shelf is a different matter: it has its own
        // brick, so it stays flagged until that brick is documented.
        d.mountStyle !== "attached" &&
        deviceDraw(d) !== null &&
        !poweredDevices.has(d.id),
    )
    .map((d) => d.id);

  const monthlyKwh = (idleW / 1000) * 24 * 30.44;
  const cost = lab.settings.energyCostPerKwh;

  const poe = poeLoads(devices);
  for (const load of poe) {
    if (load.status === "over") {
      warnings.push(
        `${load.name} promises ${load.demandW.toFixed(0)} W of PoE from a ${load.budgetW} W budget.`,
      );
    }
  }

  return {
    idleW,
    maxW,
    monthlyKwh,
    monthlyCost: monthlyKwh * cost,
    yearlyCost: (idleW / 1000) * 24 * 365.25 * cost,
    currency: lab.settings.currency,
    perRack,
    pdus,
    unpoweredDeviceIds,
    unknownDrawDeviceIds,
    poe,
    warnings,
  };
}

/**
 * PoE demand per switch, against the budget it declares.
 *
 * Demand is every PoE-capable port at its standard's full allowance, which is
 * what the switch has to be able to supply in the worst case — the same
 * reasoning as derating a breaker to 80% rather than to what happens to be
 * plugged in today. Only switches that declare a budget are reported: a switch
 * with PoE ports and no budget recorded has nothing to be measured against.
 */
function poeLoads(devices: LabDevice[]): PoeLoad[] {
  const loads: PoeLoad[] = [];

  for (const device of devices) {
    if (device.specs.kind !== "network") continue;
    const budgetW = device.specs.poeBudgetW;
    if (!budgetW) continue;

    let demandW = 0;
    let portCount = 0;
    for (const port of device.ports) {
      const watts = POE_PORT_WATTS[port.poe as keyof typeof POE_PORT_WATTS] ?? 0;
      if (watts > 0) {
        demandW += watts;
        portCount += 1;
      }
    }
    if (portCount === 0) continue;

    loads.push({
      deviceId: device.id,
      name: device.name,
      budgetW,
      demandW,
      portCount,
      // The same 80% line the breaker roll-up uses, for the same reason.
      status:
        demandW > budgetW ? "over" : demandW > budgetW * 0.8 ? "warning" : "ok",
    });
  }

  return loads;
}
