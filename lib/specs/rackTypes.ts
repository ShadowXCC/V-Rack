/**
 * Rack form factors.
 *
 * `layout` is what the renderer switches on:
 *  - "u"       a rail-and-rack-unit frame, devices placed by U position
 *  - "surface" a flat area, devices placed by free 2D position
 *  - "list"    no physical geometry at all (cloud), devices shown as cards
 *
 * `kind` is what the *model* switches on. A rack has rails, so a device in one
 * has to say how it is fixed to them and which unit it occupies. A location has
 * none of that — a desk, a wall, the cloud — so a device in one simply lives
 * there. Keeping this explicit rather than deriving it from `layout` means a
 * container can say what it is without the renderer being asked.
 */

export const RACK_LAYOUTS = ["u", "surface", "list"] as const;
export type RackLayout = (typeof RACK_LAYOUTS)[number];

export const RACK_KINDS = ["rack", "location"] as const;
export type RackKind = (typeof RACK_KINDS)[number];

export const RACK_KIND_LABELS: Record<RackKind, string> = {
  rack: "Racks",
  location: "Locations",
};

export const MOUNTING_HOLE_TYPES = ["square", "round", "threaded"] as const;
export type MountingHoleType = (typeof MOUNTING_HOLE_TYPES)[number];

export const MOUNTING_HARDWARE = ["cagenut", "rackstud", "bolt", "none"] as const;
export type MountingHardware = (typeof MOUNTING_HARDWARE)[number];

export const MOUNTING_HOLE_LABELS: Record<MountingHoleType, string> = {
  square: "Square hole",
  round: "Round hole",
  threaded: "Threaded hole",
};

export const MOUNTING_HARDWARE_LABELS: Record<MountingHardware, string> = {
  cagenut: "Cage nuts",
  rackstud: "RackStuds",
  bolt: "Bolts / screws",
  none: "None",
};

/** How the rails are held up. Only meaningful for a rack, never a location. */
export const RACK_FRAME_STYLES = ["2-post", "4-post", "enclosed"] as const;
export type RackFrameStyle = (typeof RACK_FRAME_STYLES)[number];

export const RACK_FRAME_STYLE_LABELS: Record<RackFrameStyle, string> = {
  "2-post": "Open frame, 2-post",
  "4-post": "Open frame, 4-post",
  enclosed: "Enclosed cabinet",
};

/** Hardware that physically makes sense for each hole type. */
export const HARDWARE_FOR_HOLE: Record<MountingHoleType, MountingHardware[]> = {
  square: ["cagenut", "rackstud", "none"],
  round: ["rackstud", "bolt", "none"],
  threaded: ["bolt", "none"],
};

export interface RackFormFactorDef {
  slug: string;
  label: string;
  standard: boolean;
  /** Whether devices in this container are mounted, or merely in it. */
  kind: RackKind;
  layout: RackLayout;
  /** Rail-to-rail mounting width; the real EIA figure where one exists. */
  mountingWidthMm: number | null;
  /** Overall outside width, which is what actually gets drawn. */
  outerWidthMm: number | null;
  defaultUHeight: number;
  defaultDepthMm: number | null;
  supportsHoleTypes: MountingHoleType[];
  description: string;
}

export const RACK_FORM_FACTORS = {
  "19in": {
    slug: "19in",
    label: '19" rack',
    standard: true,
    kind: "rack",
    layout: "u",
    mountingWidthMm: 450.85,
    outerWidthMm: 600,
    defaultUHeight: 42,
    defaultDepthMm: 1000,
    supportsHoleTypes: ["square", "round", "threaded"],
    description: 'The EIA-310 standard: 19" mounting width, 1U = 44.45mm.',
  },
  "10in": {
    slug: "10in",
    label: '10" rack',
    standard: true,
    kind: "rack",
    layout: "u",
    mountingWidthMm: 254,
    outerWidthMm: 300,
    defaultUHeight: 12,
    defaultDepthMm: 300,
    supportsHoleTypes: ["square", "round", "threaded"],
    description: "Half-width rack popular for compact homelabs and network closets.",
  },
  "5in": {
    slug: "5in",
    label: '5" mini rack',
    standard: true,
    kind: "rack",
    layout: "u",
    mountingWidthMm: 127,
    outerWidthMm: 160,
    defaultUHeight: 8,
    defaultDepthMm: 180,
    supportsHoleTypes: ["round", "threaded"],
    description: "Desktop mini rack sized for SBCs and small switches.",
  },
  lack: {
    slug: "lack",
    label: "LackRack",
    standard: false,
    kind: "rack",
    layout: "u",
    // An IKEA Lack side table's inner width is just over 19", which is the
    // whole joke: rack gear bolts straight to the legs.
    mountingWidthMm: 450.85,
    outerWidthMm: 550,
    defaultUHeight: 8,
    defaultDepthMm: 550,
    supportsHoleTypes: ["round", "threaded"],
    description:
      "An IKEA Lack side table used as a rack — its inner width happens to fit 19\" equipment.",
  },
  table: {
    slug: "table",
    label: "Table / surface",
    standard: false,
    kind: "location",
    layout: "surface",
    mountingWidthMm: null,
    outerWidthMm: 1200,
    defaultUHeight: 0,
    defaultDepthMm: 600,
    supportsHoleTypes: [],
    description: "A desk, bench or shelf with equipment simply sitting on it.",
  },
  freestanding: {
    slug: "freestanding",
    label: "Freestanding / floor",
    standard: false,
    kind: "location",
    layout: "surface",
    mountingWidthMm: null,
    outerWidthMm: 900,
    defaultUHeight: 0,
    defaultDepthMm: 600,
    supportsHoleTypes: [],
    description: "Towers and gear standing on the floor with no surface under them.",
  },
  wall: {
    slug: "wall",
    label: "Wall-mounted",
    standard: false,
    kind: "location",
    layout: "surface",
    mountingWidthMm: null,
    outerWidthMm: 900,
    defaultUHeight: 0,
    defaultDepthMm: 150,
    supportsHoleTypes: [],
    description: "Gear screwed to a wall — access points, wall boxes, small switches.",
  },
  desk: {
    slug: "desk",
    label: "Desk / under-desk",
    standard: false,
    kind: "location",
    layout: "surface",
    mountingWidthMm: null,
    outerWidthMm: 1400,
    defaultUHeight: 0,
    defaultDepthMm: 700,
    supportsHoleTypes: [],
    description: "A desk, or the gear tucked away underneath one.",
  },
  cabinet: {
    slug: "cabinet",
    label: "Cabinet / enclosure",
    standard: false,
    kind: "location",
    layout: "surface",
    mountingWidthMm: null,
    outerWidthMm: 800,
    defaultUHeight: 0,
    defaultDepthMm: 450,
    supportsHoleTypes: [],
    description: "A closed cupboard or enclosure with no rails — a comms cupboard, a media cabinet.",
  },
  "rack-top": {
    slug: "rack-top",
    label: "Top of rack",
    standard: false,
    kind: "location",
    layout: "surface",
    mountingWidthMm: null,
    // Drawn to the width of whatever rack it sits on, so this is only the
    // fallback for a top that has lost its rack.
    outerWidthMm: 600,
    defaultUHeight: 0,
    defaultDepthMm: 600,
    supportsHoleTypes: [],
    description:
      "The flat top of a rack. Things stood on it are beside the rack's contents, not in them, so they claim no units.",
  },
  cloud: {
    slug: "cloud",
    label: "Cloud",
    standard: false,
    kind: "location",
    layout: "list",
    mountingWidthMm: null,
    outerWidthMm: 420,
    defaultUHeight: 0,
    defaultDepthMm: null,
    supportsHoleTypes: [],
    description: "Off-site services that are part of the stack but not in the room.",
  },
  custom: {
    slug: "custom",
    label: "Custom rack",
    standard: false,
    kind: "rack",
    layout: "u",
    mountingWidthMm: 450.85,
    outerWidthMm: 600,
    defaultUHeight: 12,
    defaultDepthMm: 600,
    supportsHoleTypes: ["square", "round", "threaded"],
    description: "Define your own dimensions and unit count.",
  },
} as const satisfies Record<string, RackFormFactorDef>;

export type RackFormFactorSlug = keyof typeof RACK_FORM_FACTORS;

export const RACK_FORM_FACTOR_SLUGS = Object.keys(
  RACK_FORM_FACTORS,
) as RackFormFactorSlug[];

export function isRackFormFactor(value: string): value is RackFormFactorSlug {
  return Object.hasOwn(RACK_FORM_FACTORS, value);
}

export function rackFormFactor(slug: string): RackFormFactorDef {
  return isRackFormFactor(slug)
    ? RACK_FORM_FACTORS[slug]
    : RACK_FORM_FACTORS.custom;
}

/** Whether a container has rails, and so whether its contents are mounted. */
export function isRackKind(slug: string): boolean {
  return rackFormFactor(slug).kind === "rack";
}

/**
 * The form factor for a rack's top surface.
 *
 * Named once because the migration, the editor and the renderer all have to
 * agree on which location is a rack's lid rather than a container in its own
 * right.
 */
export const RACK_TOP_FORM_FACTOR = "rack-top";

/**
 * The form factor for somewhere off-site.
 *
 * Named for the same reason as the lid: the palette, the inspector and the
 * server all have to agree on which container holds cloud services and which
 * holds hardware, and they must not mix.
 */
export const CLOUD_FORM_FACTOR = "cloud";

export function isCloudFormFactor(slug: string): boolean {
  return slug === CLOUD_FORM_FACTOR;
}

export const RACK_FORM_FACTORS_BY_KIND: Record<RackKind, RackFormFactorDef[]> = {
  rack: RACK_FORM_FACTOR_SLUGS.map(rackFormFactor).filter((f) => f.kind === "rack"),
  location: RACK_FORM_FACTOR_SLUGS.map(rackFormFactor).filter(
    (f) => f.kind === "location",
  ),
};

/** A rack unit is 44.45mm by definition — every layout figure derives from it. */
export const MM_PER_U = 44.45;
