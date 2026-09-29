"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  cables,
  devices,
  ports,
  racks,
  wanLinks,
  workloads,
  zones,
} from "@/db/schema";
import { adminAction } from "@/lib/auth/guard";
import { catalogModel, expandPorts } from "@/lib/catalog";
import { newId } from "@/lib/id";
import { LOOSE_BLOCK_ID } from "@/lib/lab/floor";
import { updateSettings } from "@/lib/settings";
import { wouldCycle } from "@/lib/lab/workloadCycle";
import {
  deviceSpecsSchema,
  emptySpecs,
  type DeviceSpecs,
} from "@/lib/specs/schemas";
import { planCardPorts, type CardPortPlan } from "@/lib/lab/cardPorts";
import {
  ADAPTERS,
  CABLE_TYPES,
  PORT_KINDS,
  cableCategory,
  cableDetailsSchema,
  checkConnection,
  detailsFor,
  portCapacity,
  portKindFits,
} from "@/lib/specs/cabling";
import {
  asWidthFraction,
  belongsIn,
  DEVICE_TYPE_SLUGS,
  deviceType,
  isCloudType,
  hostingOf,
  mountForContainer,
  MOUNT_STYLES,
  normalizeMount,
  WIDTH_FRACTIONS,
  type MountStyle,
} from "@/lib/specs/deviceTypes";
import {
  MOUNT_WIDTHS,
  asMountWidth,
  fitsRackWidth,
  rackMountWidth,
  tooWideMessage,
  type MountWidth,
} from "@/lib/specs/mountWidth";
import {
  isRackKind,
  RACK_FORM_FACTOR_SLUGS,
  RACK_FRAME_STYLES,
  RACK_TOP_FORM_FACTOR,
  rackFormFactor,
} from "@/lib/specs/rackTypes";
import {
  addFaceAt,
  buildOccupancy,
  checkAttachment,
  checkPlacement,
  claimFor,
  consumesUnits,
  describeBlockers,
  findFreeRun,
  shelfClearance,
  type PlacementCandidate,
} from "@/lib/editor/occupancy";

/**
 * Every write the config tool performs.
 *
 * All of these go through `adminAction`, which checks the session, validates
 * the input with zod and writes an audit entry. A mutation that skips it is a
 * hole, so there are no other exported writers in this file.
 */

function touch(path = "/") {
  revalidatePath(path);
  revalidatePath("/admin", "layout");
}

/**
 * Record that a device was worked on.
 *
 * Ports and cables have no `updatedAt` of their own — only a creation time —
 * so on their own they cannot say that a label was corrected or a run of
 * fibre swapped for copper. The device carries the timestamp for its own
 * wiring instead, which is what the sidebar's "recent" ordering reads.
 *
 * Deletes have to call this with ids gathered *before* the row goes, and
 * removing a device's newest port has to count as working on it — otherwise
 * tidying up would push a device backwards in the list.
 */
async function touchDevices(ids: (string | null | undefined)[]): Promise<void> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return;
  await db
    .update(devices)
    .set({ updatedAt: new Date() })
    .where(inArray(devices.id, unique));
}

/** A `YYYY-MM-DD` from a date input, as a Date — or null for a cleared field. */
function asDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The devices a set of ports belong to. */
async function devicesBehindPorts(portIds: string[]): Promise<string[]> {
  if (portIds.length === 0) return [];
  const rows = await db
    .select({ deviceId: ports.deviceId })
    .from(ports)
    .where(inArray(ports.id, portIds))
    .all();
  return rows.map((row) => row.deviceId);
}

/* -------------------------------------------------------------------------- */
/* Racks                                                                      */
/* -------------------------------------------------------------------------- */

const rackInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Give the rack a name.").max(80),
  vendor: z.string().trim().max(80).default(""),
  model: z.string().trim().max(80).default(""),
  formFactor: z.enum(RACK_FORM_FACTOR_SLUGS as [string, ...string[]]),
  uHeight: z.number().int().min(0).max(100),
  uNumbering: z.enum(["bottom-up", "top-down"]),
  holeType: z.enum(["square", "round", "threaded"]),
  mountingHardware: z.enum(["cagenut", "rackstud", "bolt", "none"]),
  widthMm: z.number().positive().max(3000).nullable().optional(),
  depthMm: z.number().positive().max(3000).nullable().optional(),
  frameStyle: z.enum(RACK_FRAME_STYLES).nullable().optional(),
  purposeMarkdown: z.string().max(20000).default(""),
  priceCents: z.number().int().nonnegative().nullable().optional(),
  /** `YYYY-MM-DD`, as a date input gives it. */
  purchasedAt: z.string().trim().max(40).nullable().optional(),
  zoneId: z.string().nullable().optional(),
  /** Only for a rack's lid: the rack it rests on. */
  sitsOnRackId: z.string().nullable().optional(),
  imageId: z.string().nullable().optional(),
  isPublic: z.boolean(),
});

export const saveRack = adminAction(
  rackInput,
  async (input) => {
    const id = input.id ?? newId();
    const values = {
      name: input.name,
      vendor: input.vendor,
      model: input.model,
      formFactor: input.formFactor,
      uHeight: input.uHeight,
      uNumbering: input.uNumbering,
      holeType: input.holeType,
      mountingHardware: input.mountingHardware,
      widthMm: input.widthMm ?? null,
      depthMm: input.depthMm ?? null,
      // A location has no frame. Dropped here rather than trusted from the
      // form, so switching a rack to a desk cannot leave a stale one behind.
      frameStyle: isRackKind(input.formFactor) ? (input.frameStyle ?? null) : null,
      purposeMarkdown: input.purposeMarkdown,
      priceCents: input.priceCents ?? null,
      purchasedAt: asDate(input.purchasedAt),
      zoneId: input.zoneId ?? null,
      sitsOnRackId: input.sitsOnRackId ?? null,
      imageId: input.imageId ?? null,
      isPublic: input.isPublic,
      updatedAt: new Date(),
    };

    // A lid has to rest on exactly one real rack. Anything else — a lid with
    // no rack, a rack claiming to sit on something, a lid on a lid — has no
    // meaning and would either draw nowhere or draw twice.
    if (input.sitsOnRackId) {
      if (input.formFactor !== RACK_TOP_FORM_FACTOR) {
        throw new Error("Only a rack top can sit on a rack.");
      }
      if (input.sitsOnRackId === input.id) {
        throw new Error("A rack cannot sit on itself.");
      }
      const host = await db
        .select()
        .from(racks)
        .where(eq(racks.id, input.sitsOnRackId))
        .get();
      if (!host) throw new Error("That rack no longer exists.");
      if (!isRackKind(host.formFactor)) {
        throw new Error(`${host.name} is not a rack, so nothing sits on top of it.`);
      }

      const taken = await db
        .select({ id: racks.id })
        .from(racks)
        .where(eq(racks.sitsOnRackId, input.sitsOnRackId))
        .all();
      if (taken.some((r) => r.id !== id)) {
        throw new Error(`${host.name} already has a top.`);
      }
    } else if (input.formFactor === RACK_TOP_FORM_FACTOR) {
      throw new Error("A rack top has to say which rack it sits on.");
    }

    if (input.id) {
      // Shrinking a rack past what is mounted in it would leave devices
      // hanging off the top. Only a shrink is checked: a rack that is already
      // too short for its contents still has to be editable to be fixed.
      const existing = await db
        .select()
        .from(racks)
        .where(eq(racks.id, input.id))
        .get();
      const contents =
        existing &&
        (input.uHeight < existing.uHeight || input.formFactor !== existing.formFactor)
          ? await db.select().from(devices).where(eq(devices.rackId, input.id)).all()
          : [];

      let hanging: (typeof devices.$inferSelect)[] = [];
      if (existing && input.uHeight < existing.uHeight) {
        // Asked of what each device actually claims, so a shelf near the top
        // is caught by the NAS standing on it rather than only by its plate.
        const clearance = shelfClearance(contents);
        const shrunk = { ...existing, uHeight: input.uHeight };
        hanging = contents.filter((device) => {
          const claim = claimFor(shrunk, device, clearance.get(device.id) ?? 0);
          return (
            claim != null &&
            (claim.uStart < 1 || claim.uStart + claim.uHeight - 1 > input.uHeight)
          );
        });
      }
      const [first, ...rest] = hanging;
      if (first) {
        const who =
          rest.length === 0
            ? `${first.name} is mounted at U${first.uStart}`
            : `${first.name} and ${rest.length} other` +
              `${rest.length > 1 ? "s are" : " is"} mounted above it`;
        throw new Error(
          `${input.uHeight}U is not tall enough — ${who}. Move it down first.`,
        );
      }

      // Narrowing a rack past what is bolted into it, which is the height
      // guard's argument again in the other dimension. Only devices that fit
      // before and would not fit after are counted, so a rack that is somehow
      // already wrong stays editable rather than locked shut by its contents.
      if (existing && input.formFactor !== existing.formFactor) {
        const before = rackMountWidth(existing.formFactor);
        const after = rackMountWidth(input.formFactor);
        const tooWide = contents.filter(
          (device) =>
            consumesUnits(device) &&
            fitsRackWidth(asMountWidth(device.mountWidth), before) &&
            !fitsRackWidth(asMountWidth(device.mountWidth), after),
        );
        const [first, ...rest] = tooWide;
        if (first) {
          const who =
            rest.length === 0
              ? `${first.name} is`
              : `${first.name} and ${rest.length} other` +
                `${rest.length > 1 ? "s are" : " is"}`;
          throw new Error(
            `${rackFormFactor(input.formFactor).label} rails are too narrow — ` +
              `${who} too wide for them. Move ${rest.length === 0 ? "it" : "them"} out first.`,
          );
        }

        // Turning the cloud into a desk, or a desk into the cloud, would leave
        // whatever is in it on the wrong side of the line. Same rule as width:
        // only what fits now and would not after.
        const stranded = contents.filter(
          (device) =>
            belongsIn(device.typeSlug, existing.formFactor) &&
            !belongsIn(device.typeSlug, input.formFactor),
        );
        if (stranded.length > 0) {
          throw new Error(
            `${rackFormFactor(input.formFactor).label} can't hold what is in here. ` +
              "Move its contents out first.",
          );
        }
      }

      await db.update(racks).set(values).where(eq(racks.id, input.id));
    } else {
      // The end of the floor, which is the only position that does not push
      // something else out of the way.
      //
      // Asked as max + 1 rather than as a count: a count is only the end while
      // nothing has ever been deleted, and after one deletion it names a
      // position some rack already holds. The tie then falls back to whatever
      // order SQLite scanned in, which undoes an arrangement someone chose.
      const last = await db
        .select({ max: sql<number | null>`max(${racks.sortOrder})` })
        .from(racks)
        .get();
      await db
        .insert(racks)
        .values({ ...values, id, sortOrder: (last?.max ?? -1) + 1 });
    }

    touch();
    return { id };
  },
  {
    name: "rack.save",
    targetType: "rack",
    targetId: (_i, out) => out.id,
    summary: (input) => `Saved rack "${input.name}"`,
  },
);

export const deleteRack = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    // Devices cascade with the rack; their ports and cables cascade in turn.
    await db.delete(racks).where(eq(racks.id, input.id));
    touch();
    return { id: input.id };
  },
  { name: "rack.delete", targetType: "rack", targetId: (i) => i.id },
);

/**
 * Rearranges the floor.
 *
 * The whole sequence is sent in its new order rather than a single move, so the
 * result is always a clean 0..n-1 and running it twice is the same as running
 * it once — the same contract `reorderDevices` keeps, and for the same reason.
 *
 * `LOOSE_BLOCK_ID` may appear once among the ids. The devices in no container
 * are drawn on the floor as a group like any other, but they have no row to
 * carry a position, so the index it lands on is written to the settings
 * singleton instead. Everything else is a rack.
 *
 * `lib/lab/diff.ts` does not track `sortOrder`, so this writes no history noise.
 */
export const reorderRacks = adminAction(
  z.object({ ids: z.array(z.string()).max(200) }),
  async (input) => {
    const rackIds = input.ids.filter((id) => id !== LOOSE_BLOCK_ID);

    // One marker at most. Two would each claim a different position for one
    // group, and the last write would silently win.
    if (input.ids.length - rackIds.length > 1) {
      throw new Error("The loose group can only be in one place.");
    }
    if (new Set(rackIds).size !== rackIds.length) {
      throw new Error("That sequence lists the same rack twice.");
    }

    const rows = rackIds.length
      ? await db
          .select({ id: racks.id, sitsOnRackId: racks.sitsOnRackId })
          .from(racks)
          .where(inArray(racks.id, rackIds))
          .all()
      : [];

    if (rows.length !== rackIds.length) {
      throw new Error("Some of those racks no longer exist.");
    }

    // A lid is drawn as a band on the rack it belongs to rather than as a box
    // of its own, so it has no position on the floor to give it. Letting one
    // through would write a number nothing ever reads.
    if (rows.some((row) => row.sitsOnRackId != null)) {
      throw new Error("A rack top sits wherever its rack does.");
    }

    for (const [index, id] of input.ids.entries()) {
      if (id === LOOSE_BLOCK_ID) {
        await updateSettings({ looseSortOrder: index });
      } else {
        await db.update(racks).set({ sortOrder: index }).where(eq(racks.id, id));
      }
    }

    touch();
    return { count: input.ids.length };
  },
  {
    name: "rack.reorder",
    summary: (_i, out) => `Rearranged ${out.count} places on the floor`,
  },
);

/* -------------------------------------------------------------------------- */
/* Devices                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The placement guard every rack write shares.
 *
 * Adding, moving, editing and attaching all have to answer the same question,
 * and a path that answered it differently is how two devices ended up sharing
 * a unit — so there is one implementation and all of them go through it.
 *
 * Throws on a bad placement; `adminAction` turns that into the error the editor
 * renders.
 */

/**
 * Which container a device belongs to, as a pair of columns.
 *
 * Both are nullable and both mean something when they are null — no rack is
 * the loose bucket, no parent is standing on its own — so they are compared
 * with `isNull` rather than with `eq`, which against null is never true.
 */
function inContainer(rackId: string | null, parentDeviceId: string | null) {
  return and(
    rackId == null ? isNull(devices.rackId) : eq(devices.rackId, rackId),
    parentDeviceId == null
      ? isNull(devices.parentDeviceId)
      : eq(devices.parentDeviceId, parentDeviceId),
  );
}

/**
 * The position a device arriving in a container should take: the end.
 *
 * `sort_order` used to be written by nothing, so every device sat at 0 and the
 * order a location listed them in was whatever SQLite happened to scan. Now
 * that it decides what a surface looks like, anything that arrives has to be
 * given a place — and the end is the only one that does not push something
 * else out of the way.
 *
 * Scoped to the container rather than counted across the table, because a
 * device that arrived at 80 while its three siblings sat at 0, 1, 2 would be
 * ordered correctly only until the first rearrange normalised them.
 */
async function nextSortOrder(
  rackId: string | null,
  parentDeviceId: string | null,
): Promise<number> {
  const row = await db
    .select({ max: sql<number | null>`max(${devices.sortOrder})` })
    .from(devices)
    .where(inContainer(rackId, parentDeviceId))
    .get();
  return (row?.max ?? -1) + 1;
}

/**
 * Rearranges what is in one container.
 *
 * Deliberately not routed through `moveDevice`: that asks `checkPlacement`,
 * which refuses any placement in something without rails, and the whole point
 * of a surface is that it has none. Order is a column of its own, and nothing
 * about how a device is fixed changes when it moves along a desk.
 *
 * The whole container is sent in its new order rather than a single move, so
 * the result is always a clean 0..n-1 and running it twice is the same as
 * running it once. `lib/lab/diff.ts` does not track `sortOrder`, so this
 * writes no history noise — which is intended, and worth leaving alone.
 */
export const reorderDevices = adminAction(
  z.object({ ids: z.array(z.string()).min(1).max(500) }),
  async (input) => {
    const rows = await db
      .select({
        id: devices.id,
        rackId: devices.rackId,
        parentDeviceId: devices.parentDeviceId,
      })
      .from(devices)
      .where(inArray(devices.id, input.ids))
      .all();

    if (rows.length !== input.ids.length) {
      throw new Error("Some of those devices no longer exist.");
    }

    // One container at a time. Two interleaved lists would each come out
    // ordered against the other's positions, which is nobody's intent and
    // would show up on the public page rather than here.
    const key = (row: (typeof rows)[number]) =>
      `${row.rackId ?? ""}\u0000${row.parentDeviceId ?? ""}`;
    const first = rows[0]!;
    if (rows.some((row) => key(row) !== key(first))) {
      throw new Error("Those devices are not all in the same place.");
    }

    for (const [index, id] of input.ids.entries()) {
      await db.update(devices).set({ sortOrder: index }).where(eq(devices.id, id));
    }

    // The container was rearranged, not the hardware in it. Stamping every
    // device would put the whole rack at the top of the network and software
    // menus after a single drag and bury what was genuinely last edited, so
    // the rack alone carries it. The loose bucket has no row to carry it.
    if (first.rackId) {
      await db
        .update(racks)
        .set({ updatedAt: new Date() })
        .where(eq(racks.id, first.rackId));
    }

    touch();
    return { count: input.ids.length, rackId: first.rackId };
  },
  {
    name: "device.reorder",
    targetType: "rack",
    // Null for the loose bucket, which is not a row. `adminAction` records
    // that as no target rather than refusing it.
    targetId: (_i, out) => out.rackId,
    summary: (_i, out) => `Rearranged ${out.count} devices`,
  },
);

/** The rack and everything already mounted in it — what placement reads. */
async function rackContents(rackId: string) {
  const rack = await db.select().from(racks).where(eq(racks.id, rackId)).get();
  if (!rack) throw new Error("That rack no longer exists.");

  const siblings = await db
    .select()
    .from(devices)
    .where(eq(devices.rackId, rackId))
    .all();

  return { rack, siblings };
}

/** The guard itself, for callers that have already read the rack. */
function assertPlacementIn(
  rack: typeof racks.$inferSelect,
  siblings: (typeof devices.$inferSelect)[],
  candidate: PlacementCandidate,
): void {
  const result = checkPlacement(
    rack,
    buildOccupancy(rack, siblings, candidate.deviceId),
    candidate,
  );
  if (result.ok) return;

  // "That position is taken" leaves the user hunting for what took it, so name
  // the offender and where it sits.
  if (result.problem === "occupied") {
    const who = describeBlockers(result.collidesWith, siblings);
    if (who) {
      throw new Error(
        `A ${candidate.uHeight}U device won't fit at U${candidate.uStart} — ${who}.`,
      );
    }
  }

  throw new Error(result.message ?? "That position is not free.");
}

/** A device row as it will be once the write in hand has gone through. */
type PendingDevice = Pick<
  typeof devices.$inferSelect,
  | "id"
  | "typeSlug"
  | "mountStyle"
  | "parentDeviceId"
  | "uStart"
  | "uHeight"
  | "widthFraction"
  | "mountWidth"
  | "face"
  // A shelf's specs say whether its contents share its unit, which changes
  // what it claims — so ticking that box is a placement change like any other.
  | "specs"
>;

/**
 * Checks a placement against the rack as it will be *after* this write.
 *
 * Putting a NAS on a shelf does not place the NAS anywhere — it makes the
 * shelf taller, and it is the shelf that then has to fit. So the subject of
 * the check is the host when there is one, its claim is recomputed from the
 * pending row rather than the stored one, and the whole subtree is excluded
 * from the collision test because a host never collides with its own contents.
 *
 * Every path that can change what a device claims goes through here: adding,
 * saving, moving, and attaching. A path that worked it out separately is how
 * two devices came to share a unit in the first place.
 */
async function assertPlacementAfter(
  rackId: string,
  pending: PendingDevice,
): Promise<void> {
  const { rack, siblings } = await rackContents(rackId);

  const next = [
    ...siblings.filter((device) => device.id !== pending.id),
    pending as typeof devices.$inferSelect,
  ];

  const subject = pending.parentDeviceId
    ? next.find((device) => device.id === pending.parentDeviceId)
    : pending;
  // A host in another rack is not this rack's problem; `resolveAttachment`
  // has already moved the child to wherever the host lives.
  if (!subject) return;

  const claim = claimFor(rack, subject, shelfClearance(next).get(subject.id) ?? 0);
  if (!claim) return;

  assertPlacementIn(rack, next, { ...claim, deviceId: subject.id });
}

interface Attachment {
  parentDeviceId: string;
  mountStyle: MountStyle;
  /** A hosted device never sits at a unit of its own. */
  uStart: null;
  rackId: string | null;
}

/**
 * Works out what mounting a device on a host means, and refuses if it cannot.
 *
 * A child inherits its host's rack, takes the mount style the host's type
 * dictates — a shelf holds things, a board carries them — and gives up any rack
 * unit of its own. Those three move together, so every caller that sets a
 * parent derives them here rather than separately, and the rules themselves
 * stay in `occupancy.ts` where the rest of the placement rules live.
 *
 * Returns null when there is no host, leaving the caller to decide where a
 * device that is not attached to anything belongs.
 *
 * The read is not in a transaction with the write that follows, so two
 * simultaneous attachments could each pass the depth check. That is acceptable
 * for a single-user tool against a local SQLite file.
 */
async function resolveAttachment(
  child: { id: string | null },
  hostId: string | null | undefined,
): Promise<Attachment | null> {
  if (!hostId) return null;

  const all = await db
    .select({
      id: devices.id,
      parentDeviceId: devices.parentDeviceId,
      typeSlug: devices.typeSlug,
      rackId: devices.rackId,
    })
    .from(devices)
    .all();

  // A device being created has no row yet, so it has no children to cycle
  // through and an id nothing can match.
  const result = checkAttachment({ id: child.id ?? "" }, hostId, all);
  if (!result.ok) throw new Error(result.message ?? "That device cannot go there.");

  const host = all.find((device) => device.id === hostId)!;
  return {
    parentDeviceId: hostId,
    mountStyle: hostingOf(host.typeSlug)!.childMountStyle,
    uStart: null,
    rackId: host.rackId,
  };
}

/**
 * Gives every NIC that lists ports an id to tie them to.
 *
 * The form always sends one. This covers a request that did not come from it,
 * and a card whose id repeats another's, which would otherwise claim the
 * other card's ports as its own.
 */
function withCardIds(specs: DeviceSpecs): DeviceSpecs {
  if (specs.kind !== "compute" || !specs.pcie) return specs;
  const seen = new Set<string>();
  const pcie = specs.pcie.map((card) => {
    if (card.kind !== "nic" || !card.portKind || !card.portCount) return card;
    const id = card.id && !seen.has(card.id) ? card.id : newId(8);
    seen.add(id);
    return id === card.id ? card : { ...card, id };
  });
  return { ...specs, pcie };
}

/**
 * Works out what saving these specs does to the device's NIC ports, and
 * refuses before anything is written if it would pull a cable out.
 */
async function planNicPorts(
  deviceId: string,
  isNew: boolean,
  specs: DeviceSpecs,
): Promise<CardPortPlan> {
  const before = isNew
    ? null
    : ((
        await db
          .select({ specs: devices.specs })
          .from(devices)
          .where(eq(devices.id, deviceId))
          .get()
      )?.specs ?? null);
  const existing = isNew
    ? []
    : await db
        .select({
          id: ports.id,
          label: ports.label,
          kind: ports.kind,
          speedMbps: ports.speedMbps,
          index: ports.index,
        })
        .from(ports)
        .where(eq(ports.deviceId, deviceId))
        .all();

  const plan = planCardPorts({ deviceId, before, after: specs, existing });

  const leaving = plan.remove.map((port) => port.id);
  if (leaving.length > 0) {
    const plugged = await db
      .select({ a: cables.aPortId, b: cables.bPortId })
      .from(cables)
      .where(or(inArray(cables.aPortId, leaving), inArray(cables.bPortId, leaving)))
      .all();
    const busy = new Set(plugged.flatMap((cable) => [cable.a, cable.b]));
    const stuck = plan.remove.find((port) => busy.has(port.id));
    if (stuck) throw new Error(`Unplug "${stuck.label}" first.`);
  }
  for (const port of plan.update) {
    try {
      await assertCablesStillFit(port.id, port.kind);
    } catch {
      throw new Error(`Unplug "${port.label}" first.`);
    }
  }

  return plan;
}

async function applyNicPorts(deviceId: string, plan: CardPortPlan) {
  if (plan.create.length > 0) {
    await db.insert(ports).values(
      plan.create.map((port) => ({
        id: port.id,
        deviceId,
        label: port.label,
        kind: port.kind,
        speedMbps: port.speedMbps,
        poe: port.poe,
        face: port.face,
        index: port.index,
        groupLabel: port.groupLabel,
        isUplink: port.isUplink,
      })),
    );
  }
  for (const port of plan.update) {
    await db
      .update(ports)
      .set({ kind: port.kind, speedMbps: port.speedMbps, ...port.rename })
      .where(eq(ports.id, port.id));
  }
  if (plan.remove.length > 0) {
    await db.delete(ports).where(
      inArray(
        ports.id,
        plan.remove.map((port) => port.id),
      ),
    );
  }
}

const deviceInput = z.object({
  id: z.string().optional(),
  rackId: z.string().nullable(),
  parentDeviceId: z.string().nullable().optional(),
  catalogModelId: z.string().nullable().optional(),
  typeSlug: z.enum(DEVICE_TYPE_SLUGS as [string, ...string[]]),
  name: z.string().trim().min(1, "Give the device a name.").max(80),
  vendor: z.string().trim().max(60).default(""),
  model: z.string().trim().max(120).default(""),
  mountStyle: z.enum(MOUNT_STYLES),
  uStart: z.number().int().min(1).max(100).nullable(),
  uHeight: z.number().int().min(0).max(60),
  face: z.enum(["front", "rear", "both"]),
  widthFraction: z.enum(WIDTH_FRACTIONS),
  mountWidth: z.enum(MOUNT_WIDTHS),
  powerIdleW: z.number().nonnegative().max(20000).nullable().optional(),
  powerMaxW: z.number().nonnegative().max(20000).nullable().optional(),
  hostname: z.string().trim().max(120).default(""),
  primaryIp: z.string().trim().max(60).default(""),
  macAddress: z.string().trim().max(60).default(""),
  managementUrl: z.string().trim().max(300).default(""),
  serialNumber: z.string().trim().max(120).default(""),
  assetTag: z.string().trim().max(120).default(""),
  firmwareVersion: z.string().trim().max(80).default(""),
  priceCents: z.number().int().nonnegative().nullable().optional(),
  /**
   * Dates as `YYYY-MM-DD`, which is what `<input type="date">` gives.
   *
   * Both columns and the `hidePurchaseDates` toggle that masks them existed
   * before anything could set them.
   */
  purchasedAt: z.string().trim().max(40).nullable().optional(),
  warrantyUntil: z.string().trim().max(40).nullable().optional(),
  imageId: z.string().nullable().optional(),
  status: z.enum(["active", "standby", "offline", "retired", "planned"]),
  specs: deviceSpecsSchema,
  notesMarkdown: z.string().max(20000).default(""),
  privateNotes: z.string().max(20000).default(""),
  isPublic: z.boolean(),
});

export const saveDevice = adminAction(
  deviceInput,
  async (input) => {
    const id = input.id ?? newId();
    const specs = withCardIds(input.specs);

    // The draft carries a parent but derives nothing from it, so the three
    // fields that follow from one are resolved here rather than trusted.
    const attachment = await resolveAttachment({ id: input.id ?? null }, input.parentDeviceId);

    const rackId = attachment ? attachment.rackId : input.rackId;
    const container = rackId
      ? await db.select().from(racks).where(eq(racks.id, rackId)).get()
      : null;
    assertBelongsIn(input.typeSlug, container);

    // A device in a location is not mounted at all, whatever the form said.
    const forced = mountForContainer(container ?? null);
    const mount = normalizeMount(
      {
        mountStyle: forced ?? (attachment?.mountStyle ?? input.mountStyle),
        uStart: forced ? null : input.uStart,
        parentDeviceId: attachment?.parentDeviceId ?? null,
      },
      attachment?.mountStyle,
    );

    // Placement is re-validated on the server: the editor prevents a bad drop,
    // but the action has to assume the request did not come from the editor.
    // Runs for a hosted device too — putting something on a shelf is what
    // makes the shelf grow, and the grown shelf is what has to fit.
    if (rackId && !forced) {
      await assertPlacementAfter(rackId, {
        id,
        typeSlug: input.typeSlug,
        mountStyle: mount.mountStyle,
        parentDeviceId: attachment?.parentDeviceId ?? null,
        uStart: mount.uStart,
        uHeight: input.uHeight,
        widthFraction: input.widthFraction,
        mountWidth: input.mountWidth,
        face: input.face,
        specs,
      });
    }

    // A NIC's ports are part of the save, so a card that would pull a cable
    // out stops it here, before the device row changes.
    const nicPorts = await planNicPorts(id, !input.id, specs);

    const values = {
      rackId,
      parentDeviceId: attachment?.parentDeviceId ?? null,
      catalogModelId: input.catalogModelId ?? null,
      typeSlug: input.typeSlug,
      name: input.name,
      vendor: input.vendor,
      model: input.model,
      mountStyle: mount.mountStyle,
      uStart: mount.uStart,
      uHeight: input.uHeight,
      face: input.face,
      widthFraction: input.widthFraction,
      mountWidth: input.mountWidth,
      powerIdleW: input.powerIdleW ?? null,
      powerMaxW: input.powerMaxW ?? null,
      hostname: input.hostname,
      primaryIp: input.primaryIp,
      macAddress: input.macAddress,
      managementUrl: input.managementUrl,
      serialNumber: input.serialNumber,
      assetTag: input.assetTag,
      firmwareVersion: input.firmwareVersion,
      priceCents: input.priceCents ?? null,
      purchasedAt: asDate(input.purchasedAt),
      warrantyUntil: asDate(input.warrantyUntil),
      imageId: input.imageId ?? null,
      status: input.status,
      specs,
      notesMarkdown: input.notesMarkdown,
      privateNotes: input.privateNotes,
      isPublic: input.isPublic,
      updatedAt: new Date(),
    };

    if (input.id) {
      await db.update(devices).set(values).where(eq(devices.id, input.id));
    } else {
      await db.insert(devices).values({
        ...values,
        id,
        sortOrder: await nextSortOrder(values.rackId, values.parentDeviceId),
      });
    }
    await applyNicPorts(id, nicPorts);

    touch();
    return { id };
  },
  {
    name: "device.save",
    targetType: "device",
    targetId: (_i, out) => out.id,
    summary: (input) => `Saved device "${input.name}"`,
  },
);

/**
 * Refuses a device in a container it does not belong in: a cloud service
 * anywhere but a cloud location, or hardware in one.
 *
 * Only asked of a real container. The "not in anything" bucket is where a
 * deleted location leaves its contents, and what lands there has to stay
 * editable.
 */
function assertBelongsIn(
  typeSlug: string,
  container: { formFactor: string } | null | undefined,
): void {
  if (!container || belongsIn(typeSlug, container.formFactor)) return;
  throw new Error(
    isCloudType(typeSlug)
      ? "Cloud services only go in a cloud location."
      : "Only cloud services go in a cloud location.",
  );
}

/**
 * Adds a device from a catalogue model.
 *
 * The model's values are copied into the new row rather than referenced, so a
 * later catalogue update never silently rewrites someone's documented lab.
 */
export const addDeviceFromCatalog = adminAction(
  z.object({
    rackId: z.string().nullable(),
    catalogModelId: z.string().nullable(),
    typeSlug: z.enum(DEVICE_TYPE_SLUGS as [string, ...string[]]),
    uStart: z.number().int().min(1).max(100).nullable().optional(),
    parentDeviceId: z.string().nullable().optional(),
    name: z.string().trim().max(80).optional(),
    /**
     * The rack face the editor is showing. Only a preference: a unit with room
     * on both faces still gets a full-depth device. It decides which side a
     * device lands on when the other one is already taken.
     */
    preferredFace: z.enum(["front", "rear"]).optional(),
  }),
  async (input) => {
    const model = input.catalogModelId
      ? catalogModel(input.catalogModelId)
      : null;
    const type = deviceType(model?.typeSlug ?? input.typeSlug);

    const id = newId();
    // Catalogue entries for anything that does not bolt to rails record a
    // height of 0, and `??` does not fall through on 0 — so reading it that way
    // gave every Pi a clearance of nothing, and a shelf full of them still
    // reserved a single unit. The type's own default is the real figure.
    const uHeight =
      (model?.uHeight ?? 0) > 0 ? model!.uHeight : type.defaultUHeight;

    const attachment = await resolveAttachment({ id: null }, input.parentDeviceId);

    const rackId = attachment ? attachment.rackId : input.rackId;
    const container = rackId
      ? await db.select().from(racks).where(eq(racks.id, rackId)).get()
      : null;
    assertBelongsIn(model?.typeSlug ?? input.typeSlug, container);
    const forced = mountForContainer(container ?? null);

    const mountStyle: MountStyle =
      forced ??
      (attachment
        ? attachment.mountStyle
        : type.consumesU
          ? "rackmount"
          : // Nothing to bolt it to and nothing carrying it: it lands in the
            // rack unplaced, where the editor lists it until it is given a
            // home. Better than inventing a position it does not have.
            "rackmount");

    const widthFraction = model?.widthFraction ?? "full";

    // A catalogue model knows what it is. A bare type tile does not, so it
    // becomes whatever the rack takes — adding a "Switch" to a 10" rack means
    // a 10" switch, not a 19" one that cannot go in.
    const mountWidth: MountWidth =
      model?.mountWidth ??
      (container ? rackMountWidth(container.formFactor) ?? "any" : "19in");

    // A hosted device never claims a unit, whatever the caller asked for: the
    // palette can have a unit and a host armed at the same time.
    let uStart = attachment || forced ? null : input.uStart ?? null;
    // Full-depth unless the chosen unit only has one side left — see below.
    let face: "front" | "rear" | "both" = "both";

    if (rackId && !attachment && !forced && type.consumesU) {
      const { rack, siblings } = await rackContents(rackId);
      const occupancy = buildOccupancy(rack, siblings);

      // Asked before looking for a unit. Every unit would refuse it anyway,
      // but `findFreeRun` can only answer "nowhere", which the editor reports
      // as "no free run tall enough" — the wrong diagnosis entirely.
      if (!fitsRackWidth(mountWidth, rackMountWidth(rack.formFactor))) {
        throw new Error(tooWideMessage(mountWidth, rack.formFactor));
      }

      if (uStart == null) {
        // No unit asked for: drop it in the lowest run tall enough. Stays
        // full-depth, because an unasked-for unit should be one a normal
        // device fits in rather than a sliver beside something else.
        uStart = findFreeRun(rack, occupancy, {
          uHeight,
          widthFraction,
          mountWidth,
          face: "both",
        });
      } else {
        // A unit was asked for, so honour it or refuse — quietly moving the
        // device somewhere else would be worse than saying it does not fit.
        //
        // The face is resolved here rather than sent by the client, so the one
        // value that gets checked is the one that gets written. A unit whose
        // other side is taken — a rear-mounted PDU under a front-mounted patch
        // panel — still takes the device, on the side that is free.
        face =
          addFaceAt(
            rack,
            occupancy,
            uStart,
            { uHeight, widthFraction, mountWidth },
            input.preferredFace ?? "front",
          ) ?? "both";

        // Refuses with a named blocker when nothing fits on either face.
        assertPlacementIn(rack, siblings, {
          uStart,
          uHeight,
          widthFraction,
          mountWidth,
          face,
        });
      }
    }

    // Mounting something on a host does not place the new device, it makes the
    // host taller — so what gets checked is whether the host still fits.
    if (rackId && attachment) {
      await assertPlacementAfter(rackId, {
        id,
        typeSlug: model?.typeSlug ?? input.typeSlug,
        mountStyle,
        parentDeviceId: attachment.parentDeviceId,
        uStart: null,
        uHeight,
        widthFraction,
        mountWidth,
        face,
        specs: model?.defaultSpecs ?? emptySpecs(type.specKind),
      });
    }

    await db.insert(devices).values({
      id,
      rackId,
      parentDeviceId: attachment?.parentDeviceId ?? null,
      // Lands at the end of whatever it has been put in. On a surface that is
      // the position the editor then rearranges; in a rack it is unused,
      // because there the order is the unit number.
      sortOrder: await nextSortOrder(rackId, attachment?.parentDeviceId ?? null),
      catalogModelId: model?.slug ?? null,
      typeSlug: model?.typeSlug ?? input.typeSlug,
      name: input.name?.trim() || model?.model || type.label,
      vendor: model?.vendor ?? "",
      model: model?.model ?? "",
      mountStyle,
      uStart,
      uHeight,
      face,
      widthFraction,
      mountWidth,
      powerIdleW: model?.powerIdleW ?? null,
      powerMaxW: model?.powerMaxW ?? null,
      specs: model?.defaultSpecs ?? emptySpecs(type.specKind),
    });

    if (model && model.ports.length > 0) {
      const expanded = expandPorts(model.ports);
      await db.insert(ports).values(
        expanded.map((port) => ({
          id: `${id}-p${port.index}`,
          deviceId: id,
          label: port.label,
          kind: port.kind,
          speedMbps: port.speedMbps,
          poe: port.poe,
          face: port.face,
          index: port.index,
          groupLabel: port.groupLabel,
          isUplink: port.isUplink,
        })),
      );
    }

    touch();
    return { id, placed: uStart != null };
  },
  {
    name: "device.add",
    targetType: "device",
    targetId: (_i, out) => out.id,
  },
);

/** Moves a device to a new rack unit — the drag-and-drop commit. */
export const moveDevice = adminAction(
  z.object({
    id: z.string(),
    rackId: z.string().nullable(),
    uStart: z.number().int().min(1).max(100).nullable(),
    widthFraction: z.enum(WIDTH_FRACTIONS).optional(),
    face: z.enum(["front", "rear", "both"]).optional(),
  }),
  async (input) => {
    const device = await db
      .select()
      .from(devices)
      .where(eq(devices.id, input.id))
      .get();
    if (!device) throw new Error("That device no longer exists.");

    const widthFraction =
      input.widthFraction ?? asWidthFraction(device.widthFraction);
    // Dragging something does not change what it is, so its width comes from
    // the row rather than the request — and a rack that cannot take it says so.
    const mountWidth = asMountWidth(device.mountWidth);
    const face = input.face ?? device.face;

    if (input.rackId && input.rackId !== device.rackId) {
      const container = await db
        .select()
        .from(racks)
        .where(eq(racks.id, input.rackId))
        .get();
      assertBelongsIn(device.typeSlug, container);
    }

    // Dropping something into a unit takes it off whatever was carrying it —
    // it is standing on its own rails now.
    const parentDeviceId = input.uStart != null ? null : device.parentDeviceId;

    if (input.rackId && input.uStart != null) {
      // Checked through the shared guard rather than against `device.uHeight`,
      // so dragging a loaded shelf takes its contents into account instead of
      // only the plate.
      await assertPlacementAfter(input.rackId, {
        id: input.id,
        typeSlug: device.typeSlug,
        mountStyle: "rackmount",
        parentDeviceId,
        uStart: input.uStart,
        uHeight: device.uHeight,
        widthFraction,
        mountWidth,
        face,
        specs: device.specs,
      });
    }

    // A device arriving somewhere new has to be given a place in it, or it
    // keeps the number it held in the container it came from — which is some
    // other device's position, and decides where it lands among things it has
    // never stood beside. Only asked when it actually moved: a drag within one
    // rack changes the unit, not the order.
    const moved =
      device.rackId !== input.rackId || device.parentDeviceId !== parentDeviceId;
    const sortOrder = moved
      ? await nextSortOrder(input.rackId, parentDeviceId)
      : device.sortOrder;

    await db
      .update(devices)
      .set({
        rackId: input.rackId,
        uStart: input.uStart,
        widthFraction,
        face,
        mountStyle: input.uStart != null ? "rackmount" : device.mountStyle,
        parentDeviceId,
        sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(devices.id, input.id));

    touch();
    return { id: input.id };
  },
  {
    name: "device.move",
    targetType: "device",
    targetId: (i) => i.id,
    summary: (i) => `Moved device to U${i.uStart ?? "—"}`,
  },
);

export const deleteDevice = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    // Anything this device was carrying is detached, not deleted with it.
    // `parent_device_id` has no cascade, so children left behind would keep
    // pointing at a row that no longer exists — which makes them roots with no
    // unit, invisible in the rack and reachable only through the unplaced
    // list. Losing somebody's documented hardware quietly is the worse
    // failure, so they are set loose and the count is reported.
    const carried = await db
      .select({ id: devices.id, typeSlug: devices.typeSlug, rackId: devices.rackId })
      .from(devices)
      .where(eq(devices.parentDeviceId, input.id))
      .all();

    for (const child of carried) {
      const container = child.rackId
        ? await db.select().from(racks).where(eq(racks.id, child.rackId)).get()
        : null;

      await db
        .update(devices)
        .set({
          parentDeviceId: null,
          // Nothing is holding it up any more, so it has no position: in a
          // rack that is the unplaced state the editor lists, and in a
          // location there was never a position to lose.
          mountStyle: mountForContainer(container ?? null) ?? "rackmount",
          uStart: null,
          updatedAt: new Date(),
        })
        .where(eq(devices.id, child.id));
    }

    await db.delete(devices).where(eq(devices.id, input.id));
    touch();
    return { id: input.id, detached: carried.length };
  },
  { name: "device.delete", targetType: "device", targetId: (i) => i.id },
);

/* -------------------------------------------------------------------------- */
/* Ports and cables                                                           */
/* -------------------------------------------------------------------------- */

export const savePort = adminAction(
  z.object({
    id: z.string().optional(),
    deviceId: z.string(),
    label: z.string().trim().min(1).max(40),
    kind: z.enum(PORT_KINDS),
    speedMbps: z.number().int().positive().max(1_600_000).nullable().optional(),
    poe: z.enum(["none", "passive", "af", "at", "bt"]),
    face: z.enum(["front", "rear"]),
    groupLabel: z.string().trim().max(40).default(""),
    isUplink: z.boolean().default(false),
    notes: z.string().trim().max(500).default(""),
  }),
  async (input) => {
    const id = input.id ?? newId();

    // A cloud service takes a tunnel and nothing else. Asked only of a new
    // kind, so a stray port left by an import can still be relabelled.
    const device = await db
      .select({ typeSlug: devices.typeSlug })
      .from(devices)
      .where(eq(devices.id, input.deviceId))
      .get();
    if (!device) throw new Error("That device no longer exists.");
    const before = input.id
      ? await db.select({ kind: ports.kind }).from(ports).where(eq(ports.id, input.id)).get()
      : null;
    if (before?.kind !== input.kind && !portKindFits(input.kind, device.typeSlug)) {
      throw new Error("A cloud service only takes tunnel ports.");
    }

    const values = {
      deviceId: input.deviceId,
      label: input.label,
      kind: input.kind,
      speedMbps: input.speedMbps ?? null,
      poe: input.poe,
      face: input.face,
      groupLabel: input.groupLabel,
      isUplink: input.isUplink,
      notes: input.notes,
    };

    if (input.id) {
      // Changing what a port is must not leave a cable in it that no longer
      // fits — the same rule `saveCable` applies, checked from this end.
      await assertCablesStillFit(input.id, input.kind);
      await db.update(ports).set(values).where(eq(ports.id, input.id));
    } else {
      const existing = await db
        .select({ n: sql<number>`count(*)` })
        .from(ports)
        .where(eq(ports.deviceId, input.deviceId))
        .get();
      await db.insert(ports).values({ ...values, id, index: existing?.n ?? 0 });
    }

    await touchDevices([input.deviceId]);
    touch();
    return { id };
  },
  { name: "port.save", targetType: "port", targetId: (_i, out) => out.id },
);

export const deletePort = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    // Read who it belonged to while the row is still there.
    const owners = await devicesBehindPorts([input.id]);
    await db.delete(ports).where(eq(ports.id, input.id));
    await touchDevices(owners);
    touch();
    return { id: input.id };
  },
  { name: "port.delete", targetType: "port", targetId: (i) => i.id },
);

/** Ports with what the cabling rules need: their kind and their device's type. */
async function cableEnds(portIds: string[]) {
  if (portIds.length === 0) return [];
  return db
    .select({
      id: ports.id,
      label: ports.label,
      kind: ports.kind,
      typeSlug: devices.typeSlug,
    })
    .from(ports)
    .innerJoin(devices, eq(devices.id, ports.deviceId))
    .where(inArray(ports.id, portIds))
    .all();
}

/**
 * Refuses a port change that would strand a cable.
 *
 * Every cable in the port is re-checked as if the port were already the new
 * kind, and the port must still have room for all of them — a radio turned
 * back into a jack cannot keep five clients.
 */
async function assertCablesStillFit(portId: string, kind: string) {
  const attached = await db
    .select()
    .from(cables)
    .where(sql`${cables.aPortId} = ${portId} OR ${cables.bPortId} = ${portId}`)
    .all();
  if (attached.length === 0) return;

  const [self] = await cableEnds([portId]);
  if (!self) return;
  if (attached.length > portCapacity(kind, self.typeSlug)) {
    throw new Error("Unplug its cables first.");
  }

  const others = await cableEnds(
    attached.map((c) => (c.aPortId === portId ? c.bPortId : c.aPortId)),
  );
  for (const cable of attached) {
    const mineIsA = cable.aPortId === portId;
    const other = others.find(
      (p) => p.id === (mineIsA ? cable.bPortId : cable.aPortId),
    );
    if (!other) continue;
    const verdict = checkConnection(
      cable.medium,
      {
        kind,
        deviceTypeSlug: self.typeSlug,
        adapter: mineIsA ? cable.aAdapter : cable.bAdapter,
      },
      {
        kind: other.kind,
        deviceTypeSlug: other.typeSlug,
        adapter: mineIsA ? cable.bAdapter : cable.aAdapter,
      },
    );
    if (!verdict.ok) throw new Error("Unplug its cable first.");
  }
}

export const saveCable = adminAction(
  z.object({
    id: z.string().optional(),
    aPortId: z.string(),
    bPortId: z.string(),
    medium: z.enum(CABLE_TYPES),
    aAdapter: z.enum(ADAPTERS).nullable().optional(),
    bAdapter: z.enum(ADAPTERS).nullable().optional(),
    details: cableDetailsSchema.default({}),
    lengthCm: z.number().int().positive().max(100000).nullable().optional(),
    colorHex: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #ff8800.")
      .nullable()
      .optional(),
    negotiatedSpeedMbps: z
      .number()
      .int()
      .positive()
      .max(1_600_000)
      .nullable()
      .optional(),
    label: z.string().trim().max(80).default(""),
    notes: z.string().trim().max(500).default(""),
    isPublic: z.boolean().default(true),
  }),
  async (input) => {
    if (input.aPortId === input.bPortId) {
      throw new Error("A cable can't join a port to itself.");
    }

    const ends = await cableEnds([input.aPortId, input.bPortId]);
    const a = ends.find((p) => p.id === input.aPortId);
    const b = ends.find((p) => p.id === input.bPortId);
    if (!a || !b) throw new Error("That port is gone.");

    // The editor only offers what fits, but the rule lives here: a request
    // that skipped the editor gets the same answer.
    const verdict = checkConnection(
      input.medium,
      { kind: a.kind, deviceTypeSlug: a.typeSlug, adapter: input.aAdapter },
      { kind: b.kind, deviceTypeSlug: b.typeSlug, adapter: input.bAdapter },
    );
    if (!verdict.ok) throw new Error(verdict.reason);

    // Most ports take one cable. Silently allowing two would make the
    // free-port count and the topology view lie. An access point's radio is
    // the exception, and `portCapacity` is where that is decided.
    for (const end of [a, b]) {
      if (portCapacity(end.kind, end.typeSlug) === Infinity) continue;
      const clash = await db
        .select({ id: cables.id })
        .from(cables)
        .where(
          sql`(${cables.aPortId} = ${end.id} OR ${cables.bPortId} = ${end.id})`,
        )
        .all();
      if (clash.some((row) => row.id !== input.id)) {
        throw new Error(`${end.label} already has a cable.`);
      }
    }

    const id = input.id ?? newId();
    const values = {
      aPortId: input.aPortId,
      bPortId: input.bPortId,
      medium: input.medium,
      aAdapter: input.aAdapter ?? null,
      bAdapter: input.bAdapter ?? null,
      details: detailsFor(input.medium, input.details),
      lengthCm: input.lengthCm ?? null,
      colorHex: input.colorHex ?? null,
      // Only a network link negotiates a speed.
      negotiatedSpeedMbps:
        cableCategory(input.medium) === "network"
          ? (input.negotiatedSpeedMbps ?? null)
          : null,
      label: input.label,
      notes: input.notes,
      isPublic: input.isPublic,
    };

    if (input.id) {
      await db.update(cables).set(values).where(eq(cables.id, input.id));
    } else {
      await db.insert(cables).values({ ...values, id });
    }

    // A cable is work on both ends of it.
    await touchDevices(
      await devicesBehindPorts([input.aPortId, input.bPortId]),
    );
    touch();
    return { id };
  },
  { name: "cable.save", targetType: "cable", targetId: (_i, out) => out.id },
);

export const deleteCable = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    // Both ends have to be resolved before the cable row is gone.
    const row = await db
      .select({ aPortId: cables.aPortId, bPortId: cables.bPortId })
      .from(cables)
      .where(eq(cables.id, input.id))
      .get();
    const owners = row
      ? await devicesBehindPorts([row.aPortId, row.bPortId])
      : [];

    await db.delete(cables).where(eq(cables.id, input.id));
    await touchDevices(owners);
    touch();
    return { id: input.id };
  },
  { name: "cable.delete", targetType: "cable", targetId: (i) => i.id },
);

/* -------------------------------------------------------------------------- */
/* Workloads                                                                  */
/* -------------------------------------------------------------------------- */

export const saveWorkload = adminAction(
  z.object({
    id: z.string().optional(),
    deviceId: z.string(),
    parentWorkloadId: z.string().nullable().optional(),
    kind: z.enum(["os", "hypervisor", "vm", "container", "service"]),
    name: z.string().trim().min(1).max(80),
    vendor: z.string().trim().max(60).default(""),
    version: z.string().trim().max(40).default(""),
    role: z.string().trim().max(80).default(""),
    vcpu: z.number().int().positive().max(512).nullable().optional(),
    ramMb: z.number().int().positive().max(8_388_608).nullable().optional(),
    diskGb: z.number().positive().max(1_000_000).nullable().optional(),
    url: z.string().trim().max(300).default(""),
    isPublic: z.boolean().default(true),
  }),
  async (input) => {
    const id = input.id ?? newId();

    if (input.parentWorkloadId === id) {
      throw new Error("A workload cannot be nested inside itself.");
    }

    // The same rule one level further out, which only editing can reach.
    if (input.id && input.parentWorkloadId) {
      const rows = await db
        .select({ id: workloads.id, parentId: workloads.parentWorkloadId })
        .from(workloads)
        .where(eq(workloads.deviceId, input.deviceId))
        .all();

      if (wouldCycle(rows, input.id, input.parentWorkloadId)) {
        throw new Error("That would nest this inside itself.");
      }
    }

    const values = {
      deviceId: input.deviceId,
      parentWorkloadId: input.parentWorkloadId ?? null,
      kind: input.kind,
      name: input.name,
      vendor: input.vendor,
      version: input.version,
      role: input.role,
      vcpu: input.vcpu ?? null,
      ramMb: input.ramMb ?? null,
      diskGb: input.diskGb ?? null,
      url: input.url,
      isPublic: input.isPublic,
      updatedAt: new Date(),
    };

    if (input.id) {
      await db.update(workloads).set(values).where(eq(workloads.id, input.id));
    } else {
      const existing = await db
        .select({ n: sql<number>`count(*)` })
        .from(workloads)
        .where(eq(workloads.deviceId, input.deviceId))
        .get();
      await db
        .insert(workloads)
        .values({ ...values, id, sortOrder: existing?.n ?? 0 });
    }

    touch();
    return { id };
  },
  { name: "workload.save", targetType: "workload", targetId: (_i, out) => out.id },
);

export const deleteWorkload = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    // Children are re-parented to the grandparent rather than deleted: removing
    // "Docker" should not silently take every container documented under it.
    const target = await db
      .select()
      .from(workloads)
      .where(eq(workloads.id, input.id))
      .get();
    if (target) {
      await db
        .update(workloads)
        .set({ parentWorkloadId: target.parentWorkloadId })
        .where(eq(workloads.parentWorkloadId, input.id));
    }
    await db.delete(workloads).where(eq(workloads.id, input.id));
    touch();
    return { id: input.id };
  },
  { name: "workload.delete", targetType: "workload", targetId: (i) => i.id },
);

/* -------------------------------------------------------------------------- */
/* Helpers used by the editor UI                                              */
/* -------------------------------------------------------------------------- */

// `suggestRackDefaults` lived here, under "helpers used by the editor UI", with
// no caller: the rack settings form works the same figures out from
// `rackFormFactor` in the browser, which is a round trip cheaper. It is gone
// rather than wired up, now that the client no longer forgets the width.

export const setDeviceParent = adminAction(
  z.object({
    id: z.string(),
    parentDeviceId: z.string().nullable(),
  }),
  async (input) => {
    const device = await db
      .select()
      .from(devices)
      .where(eq(devices.id, input.id))
      .get();
    if (!device) throw new Error("That device no longer exists.");

    const attachment = await resolveAttachment({ id: input.id }, input.parentDeviceId);

    // Every host is hardware, so carrying something always means being in the
    // room — which a cloud service never is.
    if (attachment && isCloudType(device.typeSlug)) {
      throw new Error("Cloud services only go in a cloud location.");
    }

    // Putting it on a host makes the host taller, so the host is what has to
    // still fit. Nothing to check when detaching: the rack only ever gets
    // emptier.
    if (attachment?.rackId) {
      await assertPlacementAfter(attachment.rackId, {
        id: input.id,
        typeSlug: device.typeSlug,
        mountStyle: attachment.mountStyle,
        parentDeviceId: attachment.parentDeviceId,
        uStart: null,
        uHeight: device.uHeight,
        widthFraction: device.widthFraction,
        mountWidth: device.mountWidth,
        face: device.face,
        specs: device.specs,
      });
    }

    const container = device.rackId
      ? await db.select().from(racks).where(eq(racks.id, device.rackId)).get()
      : null;

    // Attaching and detaching both move the device between containers, and its
    // old position means nothing in the new one. Without this a HAT taken off
    // a Pi and stood on the desk keeps the position it had among the Pi's
    // children — almost always 0 — and jumps to the front of the surface.
    const sortOrder = attachment
      ? await nextSortOrder(attachment.rackId, attachment.parentDeviceId)
      : await nextSortOrder(device.rackId, null);

    await db
      .update(devices)
      .set(
        attachment
          ? { ...attachment, sortOrder, updatedAt: new Date() }
          : {
              parentDeviceId: null,
              // Detaching leaves it in the same container with nothing holding
              // it up, so it has no position. In a rack that is the unplaced
              // state the editor lists until it is given a unit.
              mountStyle: mountForContainer(container ?? null) ?? "rackmount",
              uStart: null,
              sortOrder,
              updatedAt: new Date(),
            },
      )
      .where(eq(devices.id, input.id));

    touch();
    return { id: input.id };
  },
  { name: "device.reparent", targetType: "device", targetId: (i) => i.id },
);

/* -------------------------------------------------------------------------- */
/* Internet connections                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The lab's WAN links.
 *
 * Not device-scoped like a port or a cable: a link belongs to the lab, and the
 * handoff port only says where it lands. The topology view, the stats page and
 * the detail panel have all drawn these from the start; until now the only way
 * to get one was to import a file or seed the demo.
 */
const wanLinkInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Give the connection a name.").max(80),
  provider: z.string().trim().max(80).default(""),
  medium: z
    .enum(CABLE_TYPES)
    .refine((t) => cableCategory(t) === "network", "Pick a network cable type."),
  downMbps: z.number().int().positive().max(1_600_000).nullable().optional(),
  upMbps: z.number().int().positive().max(1_600_000).nullable().optional(),
  staticIp: z.boolean().default(false),
  monthlyCostCents: z
    .number()
    .int()
    .nonnegative()
    .max(100_000_000)
    .nullable()
    .optional(),
  handoffPortId: z.string().nullable().optional(),
  notes: z.string().trim().max(2000).default(""),
  isPublic: z.boolean().default(true),
});

export const saveWanLink = adminAction(wanLinkInput, async (input) => {
  // A port takes one thing. A handoff sharing a port with a cable would make
  // the free-port count and the topology view disagree with each other.
  if (input.handoffPortId) {
    const port = await db
      .select({ id: ports.id })
      .from(ports)
      .where(eq(ports.id, input.handoffPortId))
      .get();
    if (!port) throw new Error("That handoff port no longer exists.");

    const taken = await db
      .select({ id: wanLinks.id })
      .from(wanLinks)
      .where(eq(wanLinks.handoffPortId, input.handoffPortId))
      .all();
    if (taken.some((row) => row.id !== input.id)) {
      throw new Error("Another connection already hands off to that port.");
    }
  }

  const id = input.id ?? newId();
  const values = {
    name: input.name,
    provider: input.provider,
    medium: input.medium,
    downMbps: input.downMbps ?? null,
    upMbps: input.upMbps ?? null,
    staticIp: input.staticIp,
    monthlyCostCents: input.monthlyCostCents ?? null,
    handoffPortId: input.handoffPortId ?? null,
    notes: input.notes,
    isPublic: input.isPublic,
    updatedAt: new Date(),
  };

  if (input.id) {
    await db.update(wanLinks).set(values).where(eq(wanLinks.id, input.id));
  } else {
    const last = await db
      .select({ sortOrder: wanLinks.sortOrder })
      .from(wanLinks)
      .orderBy(desc(wanLinks.sortOrder))
      .limit(1)
      .get();
    await db
      .insert(wanLinks)
      .values({ ...values, id, sortOrder: (last?.sortOrder ?? -1) + 1 });
  }

  touch();
  touch("/topology");
  touch("/stats");
  return { id };
}, {
  name: "wan.save",
  targetType: "wanLink",
  targetId: (_i, out) => out.id,
  summary: (i) => `Recorded "${i.name}"`,
});

export const deleteWanLink = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    await db.delete(wanLinks).where(eq(wanLinks.id, input.id));
    touch();
    touch("/topology");
    touch("/stats");
    return { id: input.id };
  },
  { name: "wan.delete", targetType: "wanLink", targetId: (i) => i.id },
);

export const reorderWanLinks = adminAction(
  z.object({ ids: z.array(z.string()).min(1).max(100) }),
  async (input) => {
    for (const [index, id] of input.ids.entries()) {
      await db
        .update(wanLinks)
        .set({ sortOrder: index })
        .where(eq(wanLinks.id, id));
    }
    touch();
    touch("/topology");
    return { count: input.ids.length };
  },
  { name: "wan.reorder" },
);

/* -------------------------------------------------------------------------- */
/* Zones                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Zones: which part of the building a rack is in.
 *
 * The table, the `racks.zoneId` column, its index and the select in the rack
 * settings form all existed already — but nothing could create a zone, so the
 * select was gated on a list that was always empty and hid itself forever.
 *
 * Deleting a zone does not touch its racks: `racks.zoneId` is declared
 * `onDelete: "set null"`, so they simply stop belonging anywhere.
 */
export const saveZone = adminAction(
  z.object({
    id: z.string().optional(),
    name: z.string().trim().min(1, "Give the zone a name.").max(80),
    description: z.string().trim().max(500).default(""),
  }),
  async (input) => {
    const id = input.id ?? newId();
    const values = {
      name: input.name,
      description: input.description,
      updatedAt: new Date(),
    };

    if (input.id) {
      await db.update(zones).set(values).where(eq(zones.id, input.id));
    } else {
      const last = await db
        .select({ sortOrder: zones.sortOrder })
        .from(zones)
        .orderBy(desc(zones.sortOrder))
        .limit(1)
        .get();
      await db
        .insert(zones)
        .values({ ...values, id, sortOrder: (last?.sortOrder ?? -1) + 1 });
    }

    touch();
    return { id };
  },
  {
    name: "zone.save",
    targetType: "zone",
    targetId: (_i, out) => out.id,
    summary: (i) => `Saved the "${i.name}" zone`,
  },
);

export const deleteZone = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    await db.delete(zones).where(eq(zones.id, input.id));
    touch();
    return { id: input.id };
  },
  { name: "zone.delete", targetType: "zone", targetId: (i) => i.id },
);

export const reorderZones = adminAction(
  z.object({ ids: z.array(z.string()).min(1).max(100) }),
  async (input) => {
    for (const [index, id] of input.ids.entries()) {
      await db.update(zones).set({ sortOrder: index }).where(eq(zones.id, id));
    }
    touch();
    return { count: input.ids.length };
  },
  { name: "zone.reorder" },
);
