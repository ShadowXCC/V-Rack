import { iconForDeviceType, type IconName } from "@/components/ui/Icon";
import {
  CABLE_CATEGORIES,
  CABLE_CATEGORY_INFO,
  cableCategory,
} from "@/lib/specs/cabling";
import {
  flattenDevices,
  flattenWorkloads,
  isRunnable,
  type Lab,
  type LabDevice,
} from "@/lib/lab/types";

/**
 * What the admin sidebar shows when a section is expanded.
 *
 * Pure: it takes an already-loaded lab and touches no database, so the layout
 * pays for one `loadLab()` the pages were making anyway, and the rule below
 * can be tested without standing up SQLite.
 *
 * Racks and software list what was touched most recently; cabling lists its
 * own pages. The rest of the nav has nowhere for a row to point.
 */

export type NavSectionKey = "racks" | "cabling" | "software";

export interface NavRecentItem {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  /** Trailing count, or "" when there is nothing worth saying. */
  hint: string;
}

export type NavRecents = Record<NavSectionKey, NavRecentItem[]>;

const LIMIT = 6;

/**
 * How recently a thing was worked on.
 *
 * `updatedAt` alone is not enough, because it only moves when the row itself
 * is written. Wiring a device up writes ports and cables; running something
 * on it writes workloads. All of those are the device being worked on as far
 * as anyone using the sidebar is concerned, so the score is the latest of the
 * row and everything hanging off it.
 *
 * The actions also bump the parent device now, but that only helps rows
 * written since. Deriving it here is what makes an existing database sort
 * sensibly on the first load after upgrading.
 */
function at(date: Date | null | undefined): number {
  return date ? date.getTime() : 0;
}

/**
 * Newest first, then by name.
 *
 * The tie-break is load-bearing rather than cosmetic: importing a lab file
 * stamps every row with a single timestamp, so without it a fresh import
 * would order the menu by whatever the rows happened to come back in.
 */
function byRecency(a: { at: number; label: string }, b: { at: number; label: string }) {
  return b.at - a.at || a.label.localeCompare(b.label);
}

function take<T extends { at: number; label: string }>(scored: T[]): T[] {
  return scored.sort(byRecency).slice(0, LIMIT);
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function buildNavRecents(lab: Lab): NavRecents {
  const devices = flattenDevices(lab);

  /* Racks: a rack row only moves when its own settings are saved, so the
     devices inside it have to count too — otherwise filling a rack with
     hardware would leave it at the bottom of the list. */
  const racks = take(
    lab.racks.map((rack) => {
      let score = at(rack.updatedAt);
      const walk = (list: LabDevice[]) => {
        for (const device of list) {
          score = Math.max(score, at(device.updatedAt));
          if (device.children.length) walk(device.children);
        }
      };
      walk(rack.devices);
      return {
        id: rack.id,
        label: rack.name,
        href: `/admin/racks/${rack.id}`,
        icon: "rack" as IconName,
        hint: plural(rack.devices.length, "device"),
        at: score,
      };
    }),
  );

  /* The loose bucket is a real destination on the racks index but has no row
     of its own, so it is scored by what is in it. */
  if (lab.looseDevices.length > 0) {
    const score = Math.max(...lab.looseDevices.map((d) => at(d.updatedAt)), 0);
    racks.push({
      id: "loose",
      label: "Not in anything",
      href: "/admin/racks/loose",
      icon: "chip" as IconName,
      hint: plural(lab.looseDevices.length, "device"),
      at: score,
    });
    racks.sort(byRecency);
    racks.splice(LIMIT);
  }

  /* Cabling lists its pages rather than devices: each category is a page of
     its own, so the menu is where one is chosen. The count says which have
     anything in them. */
  const perCategory = new Map<string, number>();
  for (const cable of lab.cables) {
    const category = cableCategory(cable.medium);
    perCategory.set(category, (perCategory.get(category) ?? 0) + 1);
  }
  const cabling: NavRecentItem[] = [
    { id: "editor", label: "Editor", href: "/admin/cabling", icon: "cable", hint: "" },
    ...CABLE_CATEGORIES.map((category) => {
      const n = perCategory.get(category) ?? 0;
      return {
        id: category,
        label: CABLE_CATEGORY_INFO[category].label,
        href: `/admin/cabling/${category}`,
        icon: CABLE_CATEGORY_INFO[category].icon,
        hint: n ? plural(n, "cable") : "",
      };
    }),
  ];

  const software = take(
    devices.filter(isRunnable).map((device) => {
      const all = flattenWorkloads(device.workloads);
      let score = at(device.updatedAt);
      for (const workload of all) score = Math.max(score, at(workload.updatedAt));
      return {
        id: device.id,
        label: device.name,
        href: `/admin/software?device=${device.id}`,
        icon: iconForDeviceType(device.typeSlug),
        hint: all.length ? plural(all.length, "service") : "",
        at: score,
      };
    }),
  );

  /* `at` is how the list was ordered, not something the sidebar renders. */
  const strip = (rows: (NavRecentItem & { at: number })[]): NavRecentItem[] =>
    rows.map(({ at: _at, ...item }) => item);

  return {
    racks: strip(racks),
    cabling,
    software: strip(software),
  };
}
