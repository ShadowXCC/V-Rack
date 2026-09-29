import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Inline icon set.
 *
 * Hand-drawn 24px stroke paths rather than an icon package: the app needs about
 * thirty glyphs, and inlining them keeps the bundle small and means no font or
 * sprite has to be fetched at runtime on an offline install.
 */

const PATHS = {
  rack: "M4 3h16v18H4zM4 8h16M4 13h16M4 18h16M7 5.5h.01M7 10.5h.01M7 15.5h.01",
  server: "M3 6h18v5H3zM3 13h18v5H3zM6.5 8.5h.01M6.5 15.5h.01M17 8.5h2M17 15.5h2",
  switch: "M3 8h18v8H3zM6 11.5h1.5M9 11.5h1.5M12 11.5h1.5M15 11.5h1.5M18 11.5h.5",
  network: "M12 3v5M12 16v5M5 12H3M21 12h-2M12 8a4 4 0 100 8 4 4 0 000-8zM6.5 6.5l1.8 1.8M17.5 6.5l-1.8 1.8M6.5 17.5l1.8-1.8M17.5 17.5l-1.8-1.8",
  power: "M12 3v9M7.8 6.3a7 7 0 108.4 0",
  storage: "M4 5h16v6H4zM4 13h16v6H4zM7.5 8h.01M7.5 16h.01M11 8h6M11 16h6",
  cloud: "M7 18h10a4 4 0 000-8 6 6 0 00-11.6 1.6A3.5 3.5 0 006 18z",
  database:
    "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  function: "M6 4h2.5L17 20h2M12.5 11.5L7 20",
  shelf: "M3 12h18M5 12v5M19 12v5M7 12V8h10v4",
  monitor: "M3 4h18v12H3zM9 20h6M12 16v4",
  chip: "M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  check: "M4 12.5l5 5L20 6.5",
  chevronRight: "M9 5l7 7-7 7",
  chevronLeft: "M15 5l-7 7 7 7",
  chevronDown: "M5 9l7 7 7-7",
  chevronUp: "M19 15l-7-7-7 7",
  edit: "M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16v4zM14.5 6.5l3 3",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  drag: "M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01",
  eye: "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6zM12 9a3 3 0 100 6 3 3 0 000-6z",
  eyeOff: "M4 4l16 16M10.6 6.2A9.6 9.6 0 0112 6c6.4 0 10 6 10 6a17 17 0 01-3.2 3.7M6.3 8.3C3.7 9.9 2 12 2 12s3.6 6 10 6a9.9 9.9 0 003.4-.6M9.9 9.9a3 3 0 004.2 4.2",
  sun: "M12 6a6 6 0 100 12 6 6 0 000-12zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z",
  github:
    "M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 00-1.3-3.2 4.3 4.3 0 00-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 00-6 0C6.7 2.8 5.6 3.1 5.6 3.1a4.3 4.3 0 00-.1 3.2A4.6 4.6 0 004.2 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
  play: "M7 4l13 8-13 8z",
  pause: "M8 4v16M16 4v16",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4",
  settings:
    "M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-2.7 1.1v.3a2 2 0 11-4 0v-.1a1.6 1.6 0 00-2.8-1.1l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00-1.1-2.7H3.4a2 2 0 110-4h.1a1.6 1.6 0 001.1-2.8l-.1-.1a2 2 0 112.8-2.8l.1.1A1.6 1.6 0 0010 4.6V4.4a2 2 0 114 0v.1a1.6 1.6 0 002.7 1.1l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 001.1 2.7h.3a2 2 0 110 4h-.1a1.6 1.6 0 00-1.4 1z",
  lock: "M6 11h12v9H6zM9 11V7.5a3 3 0 016 0V11",
  download: "M12 3v12M7 11l5 5 5-5M4 20h16",
  upload: "M12 21V9M7 13l5-5 5 5M4 4h16",
  warning: "M12 3l9.5 17H2.5L12 3zM12 9v5M12 17.5h.01",
  link: "M9.5 13.5a4 4 0 005.7 0l3.3-3.3a4 4 0 00-5.7-5.7l-1.4 1.4M14.5 10.5a4 4 0 00-5.7 0l-3.3 3.3a4 4 0 005.7 5.7l1.4-1.4",
  external: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5",
  history: "M3 12a9 9 0 109-9 9 9 0 00-7.6 4.2M3 3v4.5h4.5M12 7.5V12l3.5 2",
  stats: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  image: "M3 5h18v14H3zM3 15l5-4 4 3 3-3 6 5M8.5 9.5h.01",
  document: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  layers: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5",
  zoomIn: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4M11 8v6M8 11h6",
  zoomOut: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4M8 11h6",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  flip: "M12 3v18M7 7L3 12l4 5M17 7l4 5-4 5",
  info: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5h.01",
  cable: "M4 4v6a4 4 0 004 4h8a4 4 0 014 4v2M4 4h4M16 20h4",
  key: "M15 4a5 5 0 100 10 5 5 0 000-10zM11.5 12.5L3 21v0h3v-2h2v-2h2l1.5-1.5",
  logout: "M9 21H5a1 1 0 01-1-1V4a1 1 0 011-1h4M16 17l5-5-5-5M21 12H9",
  menu: "M4 7h16M4 12h16M4 17h16",
} as const;

export type IconName = keyof typeof PATHS;

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
  title?: string;
}

export function Icon({
  name,
  size = 16,
  title,
  className,
  ...props
}: IconProps) {
  const d = PATHS[name];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      {...props}
    >
      {title && <title>{title}</title>}
      <path d={d} />
    </svg>
  );
}

/**
 * The raw stroke path behind a glyph, drawn on a 24×24 grid.
 *
 * The SVG exporter cannot render an `<Icon>` — it builds markup as a string,
 * with no React and no DOM — so it reaches for the path itself and emits its
 * own `<path>`. Handing out the path keeps the exported diagram on the same
 * icon set as the screen rather than a second, drifting one.
 */
export function iconPath(name: IconName): string {
  return PATHS[name];
}

/** Maps a device type to the closest glyph in the set. */
export function iconForDeviceType(typeSlug: string): IconName {
  switch (typeSlug) {
    case "server":
    case "tower-server":
      return "server";
    case "tower-pc":
    case "mini-pc":
      return "chip";
    case "sbc":
    case "compute-module":
      return "chip";
    case "carrier-board":
    case "expansion-board":
      return "layers";
    case "switch":
    case "network-other":
      return "switch";
    case "router":
    case "firewall":
    case "access-point":
      return "network";
    case "nas":
    case "tower-nas":
    case "disk-shelf":
      return "storage";
    case "pdu":
    case "ups":
      return "power";
    case "shelf":
      return "shelf";
    case "monitor":
    case "kvm":
      return "monitor";
    case "cloud-instance":
      return "server";
    case "cloud-container":
      return "layers";
    case "cloud-function":
      return "function";
    case "cloud-storage":
      return "storage";
    case "cloud-database":
      return "database";
    case "cloud-network":
      return "network";
    case "cloud-service":
      return "cloud";
    case "patch-panel":
    case "brush-panel":
      return "cable";
    default:
      return "grid";
  }
}
