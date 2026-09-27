import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import { LOOSE_LAST } from "@/lib/lab/floor";
import type { PublicPolicy } from "@/lib/lab/policy";
import type { CableDetails } from "@/lib/specs/cabling";
import { RACK_FRAME_STYLES } from "@/lib/specs/rackTypes";
import type { DeviceSpecs } from "@/lib/specs/schemas";

/**
 * The V-Rack database.
 *
 * Two shaping rules run through the whole schema:
 *
 *  1. Anything that has to be joined, counted or pointed at from elsewhere gets
 *     its own table — ports and cables especially, because a cable between two
 *     racks is the one relationship that cannot live inside a device's JSON.
 *  2. Variable-length spec lists (RAM sticks, PCIe cards, drive groups) live in
 *     a JSON column validated by zod. For a single homelab this is a few
 *     hundred rows, so aggregate queries read them in application code rather
 *     than paying for a dozen more join tables.
 */

const now = sql`(unixepoch() * 1000)`;

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(now),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(now),
};

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

export const settings = sqliteTable("settings", {
  /** Single row, always id 1. */
  id: integer("id").primaryKey(),
  siteTitle: text("site_title").notNull().default("V-Rack"),
  ownerName: text("owner_name").notNull().default(""),
  tagline: text("tagline").notNull().default(""),
  /** Attribution link back to the project, shown in the footer. */
  projectUrl: text("project_url").notNull().default(""),
  /** The hoster's own repo or site, shown beside the attribution. */
  ownerUrl: text("owner_url").notNull().default(""),
  defaultTheme: text("default_theme", { enum: ["dark", "light"] })
    .notNull()
    .default("dark"),
  kioskEnabled: integer("kiosk_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  /** How long the kiosk tour lingers on each device, in milliseconds. */
  kioskDwellMs: integer("kiosk_dwell_ms").notNull().default(6000),
  /** Idle time before the tour starts itself on an untouched display. */
  kioskIdleMs: integer("kiosk_idle_ms").notNull().default(60000),
  /**
   * Whether visitors may download the network map.
   *
   * Off by default. The export shows nothing the page does not, but a diagram
   * is far easier to pass on than a page is, and a map of someone's network is
   * worth more to a stranger than to them — so handing one out is the hoster's
   * decision to make, not a default they have to discover and undo.
   */
  topologyExportEnabled: integer("topology_export_enabled", { mode: "boolean" })
    .notNull()
    .default(false),
  publicPolicy: text("public_policy", { mode: "json" })
    .$type<PublicPolicy>()
    .notNull(),
  energyCostPerKwh: real("energy_cost_per_kwh").notNull().default(0.15),
  currency: text("currency").notNull().default("USD"),
  /**
   * Where the "not in anything" devices stand on the floor.
   *
   * Every container carries its own position in `racks.sort_order`, but the
   * loose bucket is not a row — it is whatever is left over — so its place in
   * that sequence has nowhere else to live.
   *
   * The default is deliberately far past any real rack index rather than 0:
   * the group has always been drawn last, and a lab that has never been
   * arranged has to keep looking exactly as it does today. `reorderRacks`
   * replaces it with a real index the first time someone moves it.
   */
  looseSortOrder: integer("loose_sort_order").notNull().default(LOOSE_LAST),
  setupComplete: integer("setup_complete", { mode: "boolean" })
    .notNull()
    .default(false),
  demoSeeded: integer("demo_seeded", { mode: "boolean" })
    .notNull()
    .default(false),
  ...timestamps,
});

export type Settings = typeof settings.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Identity and security                                                      */
/* -------------------------------------------------------------------------- */

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    passwordSalt: text("password_salt").notNull(),
    /** Base32 TOTP secret; only meaningful once totpEnabled is true. */
    totpSecret: text("totp_secret"),
    totpEnabled: integer("totp_enabled", { mode: "boolean" })
      .notNull()
      .default(false),
    /** Last TOTP step accepted, so a code cannot be replayed. */
    totpLastStep: integer("totp_last_step"),
    recoveryCodes: text("recovery_codes", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
    lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_username_idx").on(t.username)],
);

export type User = typeof users.$inferSelect;

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Only the hash is stored, so a database leak does not hand over sessions. */
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
  },
  (t) => [
    uniqueIndex("sessions_token_idx").on(t.tokenHash),
    index("sessions_user_idx").on(t.userId),
  ],
);

export type Session = typeof sessions.$inferSelect;

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    summary: text("summary"),
    meta: text("meta", { mode: "json" }).$type<Record<string, unknown>>(),
    ipAddress: text("ip_address"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)],
);

export type AuditEntry = typeof auditLog.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Media                                                                      */
/* -------------------------------------------------------------------------- */

export const media = sqliteTable(
  "media",
  {
    id: text("id").primaryKey(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    /** Used to dedupe re-uploads of the same file. */
    sha256: text("sha256").notNull(),
    altText: text("alt_text").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
  },
  (t) => [index("media_sha_idx").on(t.sha256)],
);

export type Media = typeof media.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Physical layout                                                            */
/* -------------------------------------------------------------------------- */

export const zones = sqliteTable("zones", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export type Zone = typeof zones.$inferSelect;

export const racks = sqliteTable(
  "racks",
  {
    id: text("id").primaryKey(),
    zoneId: text("zone_id").references(() => zones.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    vendor: text("vendor").notNull().default(""),
    model: text("model").notNull().default(""),
    /** Slug from lib/specs/rackTypes.ts — drives geometry and the renderer. */
    formFactor: text("form_factor").notNull().default("19in"),
    /**
     * The rack this one rests on, for a "rack-top" location.
     *
     * A rack's lid is a place things live, but it is not a container in its own
     * right — it has no meaning away from the rack it belongs to, and it is
     * drawn as a band on that rack rather than as its own box on the floor. So
     * it cascades: delete the rack and its top goes with it.
     */
    sitsOnRackId: text("sits_on_rack_id").references((): AnySQLiteColumn => racks.id, {
      onDelete: "cascade",
    }),
    uHeight: integer("u_height").notNull().default(42),
    /** Most racks number upward from the bottom; some number down from the top. */
    uNumbering: text("u_numbering", { enum: ["bottom-up", "top-down"] })
      .notNull()
      .default("bottom-up"),
    holeType: text("hole_type", { enum: ["square", "round", "threaded"] })
      .notNull()
      .default("square"),
    mountingHardware: text("mounting_hardware", {
      enum: ["cagenut", "rackstud", "bolt", "none"],
    })
      .notNull()
      .default("cagenut"),
    widthMm: real("width_mm"),
    depthMm: real("depth_mm"),
    /** Open 2-post, open 4-post or enclosed. Null when unknown or not a rack. */
    frameStyle: text("frame_style", { enum: RACK_FRAME_STYLES }),
    /** Explains what this rack is for; shown in the rack's info panel. */
    purposeMarkdown: text("purpose_markdown").notNull().default(""),
    /** Masked for visitors by the same policy switches as a device's. */
    purchasedAt: integer("purchased_at", { mode: "timestamp_ms" }),
    priceCents: integer("price_cents"),
    imageId: text("image_id").references(() => media.id, {
      onDelete: "set null",
    }),
    /** Position of the rack on the floor plan, in grid columns. */
    sortOrder: integer("sort_order").notNull().default(0),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [index("racks_zone_idx").on(t.zoneId)],
);

export type Rack = typeof racks.$inferSelect;

export const devices = sqliteTable(
  "devices",
  {
    id: text("id").primaryKey(),
    rackId: text("rack_id").references(() => racks.id, { onDelete: "cascade" }),
    /**
     * Set when another device carries this one — a shelf it sits on, or a
     * board it is bolted to. Either way it is skipped by rack-unit collision
     * checks, because a Pi on a shelf and a HAT on the Pi consume no units of
     * their own. The host's type decides which of the two it is; see
     * `hosting` in lib/specs/deviceTypes.ts.
     *
     * Deliberately not a foreign key: deleting a host detaches what it was
     * carrying rather than deleting it, which `deleteDevice` does explicitly.
     */
    parentDeviceId: text("parent_device_id"),
    /** Slug of the bundled catalogue model this was created from, if any. */
    catalogModelId: text("catalog_model_id"),
    typeSlug: text("type_slug").notNull().default("generic"),
    name: text("name").notNull(),
    vendor: text("vendor").notNull().default(""),
    model: text("model").notNull().default(""),

    /* Placement */
    mountStyle: text("mount_style").notNull().default("rackmount"),
    /** Lowest rack unit occupied, in the rack's own numbering. Null off-rack. */
    uStart: integer("u_start"),
    uHeight: integer("u_height").notNull().default(1),
    face: text("face", { enum: ["front", "rear", "both"] })
      .notNull()
      .default("both"),
    widthFraction: text("width_fraction").notNull().default("full"),
    /**
     * Which width of rails it is built for — a slug from lib/specs/mountWidth.
     * `width_fraction` says where it sits across a rack; this says whether it
     * belongs in that rack at all.
     */
    mountWidth: text("mount_width").notNull().default("any"),
    /**
     * Free placement on surface-layout racks, as a percentage of the surface.
     *
     * **Reserved, and not wired up.** No action writes these and no renderer
     * reads them: a surface lays its contents out by `sortOrder`, which is what
     * `EditableSurface` drags and what the public floor draws. They survive an
     * export and an import so a future coordinate layout would not have to
     * invent a new field, but nothing today will populate them — treat a
     * non-null value as data from somewhere else, not as a position in use.
     */
    surfaceX: real("surface_x"),
    surfaceY: real("surface_y"),
    sortOrder: integer("sort_order").notNull().default(0),

    /* Power, used by the budget roll-up */
    powerIdleW: real("power_idle_w"),
    powerMaxW: real("power_max_w"),

    /* Operational detail — most of this is maskable on the public site */
    hostname: text("hostname").notNull().default(""),
    primaryIp: text("primary_ip").notNull().default(""),
    macAddress: text("mac_address").notNull().default(""),
    managementUrl: text("management_url").notNull().default(""),
    serialNumber: text("serial_number").notNull().default(""),
    assetTag: text("asset_tag").notNull().default(""),
    firmwareVersion: text("firmware_version").notNull().default(""),
    purchasedAt: integer("purchased_at", { mode: "timestamp_ms" }),
    priceCents: integer("price_cents"),
    warrantyUntil: integer("warranty_until", { mode: "timestamp_ms" }),

    status: text("status", {
      enum: ["active", "standby", "offline", "retired", "planned"],
    })
      .notNull()
      .default("active"),

    specs: text("specs", { mode: "json" }).$type<DeviceSpecs>().notNull(),
    notesMarkdown: text("notes_markdown").notNull().default(""),
    /** Notes only ever shown in the config tool. */
    privateNotes: text("private_notes").notNull().default(""),
    imageId: text("image_id").references(() => media.id, {
      onDelete: "set null",
    }),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index("devices_rack_idx").on(t.rackId),
    index("devices_parent_idx").on(t.parentDeviceId),
    index("devices_type_idx").on(t.typeSlug),
  ],
);

export type Device = typeof devices.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Connectivity                                                               */
/* -------------------------------------------------------------------------- */

export const ports = sqliteTable(
  "ports",
  {
    id: text("id").primaryKey(),
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    kind: text("kind").notNull().default("rj45"),
    speedMbps: integer("speed_mbps"),
    poe: text("poe", { enum: ["none", "passive", "af", "at", "bt"] })
      .notNull()
      .default("none"),
    face: text("face", { enum: ["front", "rear"] })
      .notNull()
      .default("rear"),
    /** Position within its group, used to lay ports out on the faceplate. */
    index: integer("index").notNull().default(0),
    groupLabel: text("group_label").notNull().default(""),
    isUplink: integer("is_uplink", { mode: "boolean" }).notNull().default(false),
    notes: text("notes").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
  },
  (t) => [index("ports_device_idx").on(t.deviceId)],
);

export type Port = typeof ports.$inferSelect;

export const cables = sqliteTable(
  "cables",
  {
    id: text("id").primaryKey(),
    aPortId: text("a_port_id")
      .notNull()
      .references(() => ports.id, { onDelete: "cascade" }),
    bPortId: text("b_port_id")
      .notNull()
      .references(() => ports.id, { onDelete: "cascade" }),
    /** Cable type slug from lib/specs/cabling. Named before there were types. */
    medium: text("medium").notNull().default("cat6"),
    /**
     * Adapter fitted at each end, e.g. DP→HDMI, when the port cannot take this
     * cable as it stands. Null when the cable plugs straight in.
     */
    aAdapter: text("a_adapter"),
    bAdapter: text("b_adapter"),
    /** Type-specific settings — shielding, gauge, HDMI version and so on. */
    details: text("details", { mode: "json" })
      .$type<CableDetails>()
      .notNull()
      .default(sql`'{}'`),
    lengthCm: integer("length_cm"),
    /** Physical cable colour, so the drawing matches the room. */
    colorHex: text("color_hex"),
    negotiatedSpeedMbps: integer("negotiated_speed_mbps"),
    label: text("label").notNull().default(""),
    notes: text("notes").notNull().default(""),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(now),
  },
  (t) => [
    index("cables_a_idx").on(t.aPortId),
    index("cables_b_idx").on(t.bPortId),
  ],
);

export type Cable = typeof cables.$inferSelect;

export const wanLinks = sqliteTable("wan_links", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  provider: text("provider").notNull().default(""),
  medium: text("medium").notNull().default("fiber-os2"),
  downMbps: integer("down_mbps"),
  upMbps: integer("up_mbps"),
  staticIp: integer("static_ip", { mode: "boolean" }).notNull().default(false),
  monthlyCostCents: integer("monthly_cost_cents"),
  /** The device the handoff lands on, e.g. the ONT or the firewall's WAN port. */
  handoffPortId: text("handoff_port_id").references(() => ports.id, {
    onDelete: "set null",
  }),
  notes: text("notes").notNull().default(""),
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export type WanLink = typeof wanLinks.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Software stack                                                             */
/* -------------------------------------------------------------------------- */

export const workloads = sqliteTable(
  "workloads",
  {
    id: text("id").primaryKey(),
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    /** Nests to form the real stack: hypervisor > VM > container runtime > app. */
    parentWorkloadId: text("parent_workload_id"),
    kind: text("kind", {
      enum: ["os", "hypervisor", "vm", "container", "service"],
    })
      .notNull()
      .default("service"),
    name: text("name").notNull(),
    vendor: text("vendor").notNull().default(""),
    version: text("version").notNull().default(""),
    /** What it does, in a few words, e.g. "Media server". */
    role: text("role").notNull().default(""),
    vcpu: integer("vcpu"),
    ramMb: integer("ram_mb"),
    diskGb: real("disk_gb"),
    url: text("url").notNull().default(""),
    notesMarkdown: text("notes_markdown").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index("workloads_device_idx").on(t.deviceId),
    index("workloads_parent_idx").on(t.parentWorkloadId),
  ],
);

export type Workload = typeof workloads.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Content and history                                                        */
/* -------------------------------------------------------------------------- */

export const pages = sqliteTable(
  "pages",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    bodyMarkdown: text("body_markdown").notNull().default(""),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    showInNav: integer("show_in_nav", { mode: "boolean" })
      .notNull()
      .default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("pages_slug_idx").on(t.slug)],
);

export type Page = typeof pages.$inferSelect;

/**
 * An era in the lab's history.
 *
 * `payload` holds a complete lab state in the same JSON shape used by
 * export/import, which means a history entry, a backup file and the bundled
 * demo lab are all one format with one validator. Eras are fully editable:
 * the hoster can backdate one, rewrite the hardware in it, or author an era
 * from before they ever used V-Rack.
 */
export const snapshots = sqliteTable(
  "snapshots",
  {
    id: text("id").primaryKey(),
    label: text("label").notNull(),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
    summaryMarkdown: text("summary_markdown").notNull().default(""),
    payload: text("payload", { mode: "json" }).$type<unknown>().notNull(),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [index("snapshots_occurred_idx").on(t.occurredAt)],
);

export type Snapshot = typeof snapshots.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Relations                                                                  */
/* -------------------------------------------------------------------------- */

export const zonesRelations = relations(zones, ({ many }) => ({
  racks: many(racks),
}));

export const racksRelations = relations(racks, ({ one, many }) => ({
  zone: one(zones, { fields: [racks.zoneId], references: [zones.id] }),
  image: one(media, { fields: [racks.imageId], references: [media.id] }),
  devices: many(devices),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  rack: one(racks, { fields: [devices.rackId], references: [racks.id] }),
  parent: one(devices, {
    fields: [devices.parentDeviceId],
    references: [devices.id],
    relationName: "hostedDevices",
  }),
  children: many(devices, { relationName: "hostedDevices" }),
  image: one(media, { fields: [devices.imageId], references: [media.id] }),
  ports: many(ports),
  workloads: many(workloads),
}));

export const portsRelations = relations(ports, ({ one }) => ({
  device: one(devices, { fields: [ports.deviceId], references: [devices.id] }),
}));

export const workloadsRelations = relations(workloads, ({ one, many }) => ({
  device: one(devices, {
    fields: [workloads.deviceId],
    references: [devices.id],
  }),
  parent: one(workloads, {
    fields: [workloads.parentWorkloadId],
    references: [workloads.id],
    relationName: "workloadTree",
  }),
  children: many(workloads, { relationName: "workloadTree" }),
}));

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));
