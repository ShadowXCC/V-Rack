import type { Topology } from "@/lib/lab/topology";
import {
  CABLE_TYPES,
  cableColorToken,
  cableTypeLabel,
  dashArray,
} from "@/lib/specs/cabling";
import { iconForDeviceType, iconPath } from "@/components/ui/Icon";
import {
  NODE_H,
  NODE_W,
  PAD,
  edgePath,
  type TopologyLayout,
} from "./layout";

/**
 * The network map as a file you can send someone.
 *
 * The diagram is rebuilt from the layout rather than scraped out of the DOM, so
 * what lands in the file does not depend on how far the viewer had scrolled or
 * how far they had zoomed. It also means the export carries exactly the data
 * the page was given — already masked by `publicLab` — so there is no second
 * path to the lab that could leak something the public policy hides.
 */

const FONT =
  "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO =
  "ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace";

const HEADER_H = 54;
const LEGEND_H = 34;

/** Every colour the drawing needs, as literal sRGB. */
export interface ExportPalette {
  surface: string;
  panel: string;
  border: string;
  accent: string;
  text: string;
  textMuted: string;
  warning: string;
  cable: Record<string, string>;
  cableDefault: string;
}

/**
 * Resolves a design token to a hex colour.
 *
 * The tokens are authored in `oklch`, which the current browser understands but
 * a design tool opening the exported file might not. Painting the colour onto a
 * canvas and reading the pixel back is the one conversion that does not require
 * reimplementing a colour space: whatever the browser can render, this can
 * write down as sRGB.
 */
function resolveColor(token: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;

  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(token)
    .trim();
  if (!raw) return fallback;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return raw;

    ctx.fillStyle = "#000";
    ctx.fillStyle = raw;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v!.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    // A tainted or unavailable canvas is no reason to fail the export; the raw
    // token still renders correctly in any browser opening the file.
    return raw;
  }
}

/** Reads the palette out of the page, so an export matches the current theme. */
export function readPalette(): ExportPalette {
  const cable: Record<string, string> = {};
  for (const type of CABLE_TYPES) {
    cable[type] = resolveColor(cableColorToken(type), "#888888");
  }

  return {
    surface: resolveColor("--vr-surface-0", "#ffffff"),
    panel: resolveColor("--vr-surface-1", "#f5f5f5"),
    border: resolveColor("--vr-border", "#cccccc"),
    accent: resolveColor("--vr-accent", "#3b9fc4"),
    text: resolveColor("--vr-text", "#111111"),
    textMuted: resolveColor("--vr-text-muted", "#777777"),
    warning: resolveColor("--vr-warning", "#c88a25"),
    cable,
    cableDefault: resolveColor("--vr-cable-copper", "#b08a3c"),
  };
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * SVG has no text-overflow, so anything too wide has to be cut by hand. The
 * ratio is the average advance of the sans stack at these sizes — close enough
 * that labels stop inside their box without measuring every glyph.
 */
function truncate(value: string, maxWidth: number, fontSize: number): string {
  const perChar = fontSize * 0.55;
  const max = Math.floor(maxWidth / perChar);
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(1, max - 1))}…`;
}

export interface ExportOptions {
  title: string;
  subtitle?: string;
  palette?: ExportPalette;
}

/** Builds a standalone SVG document for the whole graph. */
export function buildExportSvg(
  layout: TopologyLayout,
  topology: Topology,
  options: ExportOptions,
): string {
  const palette = options.palette ?? readPalette();

  const media = [...new Set(topology.edges.map((e) => e.medium))].sort();
  const legendH = media.length > 0 ? LEGEND_H : 0;

  const width = Math.max(layout.totalWidth, 420);
  const height = layout.totalHeight + HEADER_H + legendH;

  const parts: string[] = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
      `viewBox="0 0 ${width} ${height}" font-family="${esc(FONT)}">`,
  );
  parts.push(
    `<title>${esc(options.title)}</title>`,
    `<rect width="${width}" height="${height}" fill="${palette.surface}"/>`,
  );

  /* Header ---------------------------------------------------------------- */
  parts.push(
    `<text x="${PAD}" y="26" font-size="15" font-weight="600" fill="${palette.text}">` +
      `${esc(options.title)}</text>`,
  );
  if (options.subtitle) {
    parts.push(
      `<text x="${PAD}" y="42" font-size="10" fill="${palette.textMuted}">` +
        `${esc(options.subtitle)}</text>`,
    );
  }
  parts.push(
    `<line x1="0" y1="${HEADER_H - 1}" x2="${width}" y2="${HEADER_H - 1}" ` +
      `stroke="${palette.border}" stroke-width="1"/>`,
  );

  /* Drawing --------------------------------------------------------------- */
  // The graph is centred when it is narrower than the minimum page width, so a
  // two-node lab does not sit hard against the left edge.
  const offsetX = Math.max(0, (width - layout.totalWidth) / 2);
  parts.push(
    `<g transform="translate(${offsetX + layout.contentX}, ${HEADER_H + layout.contentY})">`,
  );

  parts.push(`<g fill="none" stroke-linecap="round">`);
  for (const placed of layout.edges) {
    const stroke = palette.cable[placed.edge.medium] ?? palette.cableDefault;
    const pattern = dashArray(placed.edge.medium);
    const dash = pattern ? ` stroke-dasharray="${pattern}"` : "";
    parts.push(
      `<path d="${edgePath(placed)}" stroke="${stroke}" stroke-width="1.25" opacity="0.55"${dash}/>`,
    );
  }
  parts.push(`</g>`);

  for (const { node, x, y } of layout.nodes) {
    parts.push(`<g transform="translate(${x}, ${y})">`);
    parts.push(
      `<rect width="${NODE_W}" height="${NODE_H}" rx="6" ` +
        `fill="${palette.panel}" stroke="${palette.border}" stroke-width="1"/>`,
    );

    // The glyph is drawn on a 24×24 grid, so it is scaled to the 12px the
    // interactive node uses and nudged onto the text baseline.
    const glyph = iconPath(
      node.typeSlug === "wan" ? "cloud" : iconForDeviceType(node.typeSlug),
    );
    parts.push(
      `<g transform="translate(9, 10) scale(0.5)" fill="none" ` +
        `stroke="${palette.textMuted}" stroke-width="3.2" ` +
        `stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="${glyph}"/></g>`,
    );

    parts.push(
      `<text x="26" y="19" font-size="11" fill="${palette.text}">` +
        `${esc(truncate(node.label, NODE_W - 34, 11))}</text>`,
    );
    parts.push(
      `<text x="9" y="34" font-size="9" fill="${palette.textMuted}">` +
        `${esc(truncate(node.sublabel, NODE_W - 48, 9))}</text>`,
    );

    if (node.portCount > 0) {
      parts.push(
        `<text x="${NODE_W - 9}" y="34" font-size="9" text-anchor="end" ` +
          `font-family="${esc(MONO)}" ` +
          `fill="${node.freePorts === 0 ? palette.warning : palette.textMuted}">` +
          `${node.freePorts}/${node.portCount}</text>`,
      );
    }
    parts.push(`</g>`);
  }

  // Pulled back out of the content offset into the label gutter.
  for (const tier of layout.tiers) {
    parts.push(
      `<text x="${layout.labelX - layout.contentX}" y="${tier.y + NODE_H / 2}" ` +
        `font-size="8" letter-spacing="0.6" fill="${palette.textMuted}" opacity="0.7">` +
        `${esc(tier.label.toUpperCase())}</text>`,
    );
  }

  parts.push(`</g>`);

  /* Legend ---------------------------------------------------------------- */
  if (media.length > 0) {
    const y = height - LEGEND_H / 2;
    let x = PAD;
    parts.push(
      `<line x1="0" y1="${height - LEGEND_H}" x2="${width}" y2="${height - LEGEND_H}" ` +
        `stroke="${palette.border}" stroke-width="1"/>`,
    );
    for (const medium of media) {
      const stroke = palette.cable[medium] ?? palette.cableDefault;
      const label = cableTypeLabel(medium);
      parts.push(
        `<line x1="${x}" y1="${y}" x2="${x + 16}" y2="${y}" stroke="${stroke}" ` +
          `stroke-width="2" stroke-linecap="round"/>`,
        `<text x="${x + 22}" y="${y + 3}" font-size="9" fill="${palette.textMuted}">` +
          `${esc(label)}</text>`,
      );
      x += 30 + label.length * 5.2 + 12;
    }
  }

  parts.push(`</svg>`);
  return parts.join("");
}

/* -------------------------------------------------------------------------- */
/* Delivery                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Built and revoked in the browser: no temporary file is written on the server
 * and nothing leaves the machine — the same rule the lab backup follows.
 */
function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadSvg(svg: string, filename: string): void {
  saveBlob(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), filename);
}

/**
 * Rasterises the SVG through an offscreen canvas.
 *
 * Everything in the document is inline — no external images, no webfont — so
 * the canvas is never tainted and `toBlob` is allowed to read it back.
 */
export async function downloadPng(
  svg: string,
  filename: string,
  scale = 2,
): Promise<void> {
  const url = URL.createObjectURL(
    new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
  );

  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser would not provide a canvas.");
    ctx.scale(scale, scale);
    ctx.drawImage(image, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("The image could not be encoded.");
    saveBlob(blob, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The diagram could not be rendered."));
    image.src = url;
  });
}

/** A filename in the same shape the lab backup uses. */
export function exportFilename(siteTitle: string, extension: string): string {
  const slug =
    siteTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "v-rack";
  return `${slug}-network-${new Date().toISOString().slice(0, 10)}.${extension}`;
}
