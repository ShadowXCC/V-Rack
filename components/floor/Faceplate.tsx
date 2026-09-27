import * as React from "react";
import { deviceType, type FaceplateStyle } from "@/lib/specs/deviceTypes";
import { isPowerPortKind } from "@/lib/specs/common";
import type { LabDevice } from "@/lib/lab/types";
import { cn } from "@/lib/cn";

/**
 * Placeholder equipment artwork.
 *
 * Real photographs are coming later; until then a faceplate is drawn from the
 * device's own data so it still carries information. A 24-port switch shows 24
 * port squares, a disk shelf shows its actual bay count, a PDU shows its
 * outlets. That means these placeholders are not filler — they are a diagram,
 * and they stay useful even once images exist behind them.
 */

export interface FaceplateProps {
  style: FaceplateStyle;
  typeSlug: string;
  /** How many rack units tall the drawing is, for choosing detail density. */
  uHeight: number;
  face: "front" | "rear";
  portCount?: number;
  bayCount?: number;
  outletCount?: number;
  antennaCount?: number;
  /** Scales detail down when the whole floor is zoomed out. */
  compact?: boolean;
}

export function Faceplate({
  style,
  typeSlug,
  uHeight,
  face,
  portCount = 0,
  bayCount = 0,
  outletCount = 0,
  antennaCount = 0,
  compact = false,
}: FaceplateProps) {
  const hue = deviceType(typeSlug).hue;

  // A router type covers both the 1U box on the rails and the consumer thing
  // with aerials out of every corner, so the type alone cannot choose between
  // them. The device's own spec can, which is the same reason the counts below
  // are read from it rather than guessed.
  const drawn: FaceplateStyle =
    antennaCount > 0 && (style === "switch" || style === "box")
      ? "wireless"
      : style;

  // Below a certain size the detail turns into visual noise, so it is dropped
  // rather than drawn at an illegible scale.
  if (compact) {
    return (
      <div
        className="absolute inset-y-0 left-1 w-0.5 rounded-full opacity-60"
        style={{ background: `oklch(0.75 0.12 ${hue})` }}
        aria-hidden="true"
      />
    );
  }

  switch (drawn) {
    case "switch":
      return <SwitchFace portCount={portCount} hue={hue} />;
    case "wireless":
      return (
        <WirelessFace
          antennaCount={antennaCount}
          portCount={portCount}
          hue={hue}
        />
      );
    case "patch":
      return <PatchFace portCount={portCount || 24} />;
    case "server":
      return <ServerFace uHeight={uHeight} face={face} bayCount={bayCount} />;
    case "disk-shelf":
      return <DiskShelfFace bayCount={bayCount || 12} uHeight={uHeight} />;
    case "pdu":
      return <PduFace outletCount={outletCount || 8} />;
    case "ups":
      return <UpsFace />;
    case "brush":
      return <BrushFace />;
    case "blank":
      return <BlankFace />;
    case "shelf":
      return <ShelfFace />;
    case "screen":
      return <ScreenFace />;
    case "cloud":
      return <CloudFace hue={hue} />;
    case "tower":
    case "box":
    case "board":
      return <BoxFace hue={hue} style={drawn} />;
    default:
      return <BlankFace />;
  }
}

/**
 * Pulls the counts the faceplate needs out of whichever spec kind applies.
 *
 * It lives beside the drawing rather than in one of the views because all of
 * them need it: a device drawn in a rack, on a shelf, in the editor and on a
 * surface is the same device, and it would be odd for its port count to be real
 * in one of those and a placeholder in the rest.
 */
export function faceplateCounts(device: LabDevice): {
  portCount: number;
  bayCount: number;
  outletCount: number;
  antennaCount: number;
} {
  const specs = device.specs;
  let portCount = device.ports.filter(
    (p) => !isPowerPortKind(p.kind) && p.kind !== "wifi",
  ).length;
  let bayCount = 0;
  let outletCount = 0;
  let antennaCount = 0;

  if (specs.kind === "network") {
    const declared = (specs.ports ?? []).reduce((s, g) => s + g.count, 0);
    if (declared > 0) portCount = declared;
    antennaCount = specs.antennaCount ?? 0;
  } else if (specs.kind === "compute") {
    bayCount = (specs.storage ?? []).reduce((s, e) => s + (e.count ?? 0), 0);
  } else if (specs.kind === "disk-shelf") {
    bayCount = specs.bayCount ?? 0;
  } else if (specs.kind === "pdu") {
    outletCount =
      (specs.circuits ?? []).reduce((s, c) => s + c.outletCount, 0) || 8;
  } else if (specs.kind === "patch-panel") {
    portCount = specs.portCount ?? 24;
  }

  return { portCount, bayCount, outletCount, antennaCount };
}

/* -------------------------------------------------------------------------- */

function SwitchFace({ portCount, hue }: { portCount: number; hue: number }) {
  const count = Math.min(portCount || 8, 52);
  // Real switches stack RJ45 in two staggered rows, which is also what keeps a
  // 48-port panel legible at 1U.
  const rows = count > 12 ? 2 : 1;
  const perRow = Math.ceil(count / rows);

  return (
    <div className="absolute inset-0 flex items-center gap-[3px] px-2" aria-hidden="true">
      <div
        className="flex-1 grid gap-[2px] min-w-0"
        style={{
          gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          maxHeight: "62%",
        }}
      >
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="rounded-[1px] bg-chassis-vent border-t"
            style={{ borderColor: `oklch(0.6 0.05 ${hue} / 0.35)` }}
          />
        ))}
      </div>
      <div className="flex flex-col gap-[2px] pl-1 border-l border-chassis-edge/30">
        <span className="vr-led" data-state="green" />
        <span className="vr-led" data-state="amber" />
      </div>
    </div>
  );
}

function WirelessFace({
  antennaCount,
  portCount,
  hue,
}: {
  antennaCount: number;
  portCount: number;
  hue: number;
}) {
  // Past a dozen the stalks overlap into a smear, and no consumer router has
  // more anyway.
  const antennas = Math.min(antennaCount, 12);
  const ports = Math.min(portCount || 4, 12);

  return (
    <div className="absolute inset-0 flex flex-col" aria-hidden="true">
      <div className="relative flex-1 flex items-end justify-center gap-[3px] px-2">
        {Array.from({ length: antennas }).map((_, i) => {
          // Fan them symmetrically about the middle: the outermost pair leans
          // hardest, a lone aerial stands straight up. This is the crab.
          const offset = antennas === 1 ? 0 : (i / (antennas - 1)) * 2 - 1;
          return (
            <span
              key={i}
              className="w-[2px] h-[80%] rounded-full origin-bottom"
              style={{
                transform: `rotate(${(offset * 34).toFixed(1)}deg)`,
                background: `oklch(0.7 0.09 ${hue})`,
              }}
            />
          );
        })}
      </div>
      <div className="h-[38%] min-h-[5px] flex items-center gap-[3px] px-2 border-t border-chassis-edge/30 bg-chassis-alt/50">
        <span className="vr-led" data-state="green" />
        <div
          className="flex-1 grid gap-[2px] min-w-0"
          style={{
            gridTemplateColumns: `repeat(${ports}, minmax(0, 1fr))`,
            maxHeight: "60%",
          }}
        >
          {Array.from({ length: ports }).map((_, i) => (
            <div
              key={i}
              className="rounded-[1px] bg-chassis-vent border-t"
              style={{ borderColor: `oklch(0.6 0.05 ${hue} / 0.35)` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function PatchFace({ portCount }: { portCount: number }) {
  const count = Math.min(portCount, 48);
  const rows = count > 24 ? 2 : 1;
  const perRow = Math.ceil(count / rows);

  return (
    <div className="absolute inset-0 flex items-center px-2" aria-hidden="true">
      <div
        className="flex-1 grid gap-[2px]"
        style={{
          gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          maxHeight: "64%",
        }}
      >
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="rounded-[1px] bg-surface-0/70 border border-chassis-edge/25"
          />
        ))}
      </div>
    </div>
  );
}

function ServerFace({
  uHeight,
  face,
  bayCount,
}: {
  uHeight: number;
  face: "front" | "rear";
  bayCount: number;
}) {
  if (face === "rear") {
    return (
      <div className="absolute inset-0 flex items-center justify-between px-2 gap-2" aria-hidden="true">
        <div className="flex gap-1">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="h-1/2 w-6 rounded-[2px] bg-chassis-vent/80 border border-chassis-edge/25"
              style={{ minHeight: 8 }}
            />
          ))}
        </div>
        <div className="flex-1 vr-vents h-2/3 rounded-[2px] opacity-70" />
        <div className="flex gap-[3px]">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="w-1.5 h-2 rounded-[1px] bg-surface-0/70" />
          ))}
        </div>
      </div>
    );
  }

  // Front: drive bays where the device has them, vents where it doesn't.
  const bays = Math.min(bayCount, 24);
  return (
    <div className="absolute inset-0 flex items-center gap-2 px-2" aria-hidden="true">
      <div className="flex flex-col gap-[3px] py-1">
        <span className="vr-led" data-state="green" />
        {uHeight > 1 && <span className="vr-led" data-state="blue" />}
      </div>
      {bays > 0 ? (
        <div
          className="flex-1 grid gap-[2px] h-[78%]"
          style={{
            gridTemplateColumns: `repeat(${Math.ceil(bays / Math.min(uHeight, 2))}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${Math.min(uHeight, 2)}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: bays }).map((_, i) => (
            <div
              key={i}
              className="rounded-[1px] bg-chassis-alt border-l-2 border-chassis-edge/40"
            />
          ))}
        </div>
      ) : (
        <div className="flex-1 vr-vents h-2/3 rounded-[2px] opacity-60" />
      )}
      <div className="w-6 h-2/3 rounded-[2px] bg-chassis-vent/60 border border-chassis-edge/20" />
    </div>
  );
}

function DiskShelfFace({
  bayCount,
  uHeight,
}: {
  bayCount: number;
  uHeight: number;
}) {
  const rows = Math.max(1, Math.min(uHeight, 4));
  const perRow = Math.ceil(bayCount / rows);

  return (
    <div className="absolute inset-0 px-2 py-1.5" aria-hidden="true">
      <div
        className="grid gap-[2px] h-full"
        style={{
          gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: Math.min(bayCount, 60) }).map((_, i) => (
          <div
            key={i}
            className="rounded-[1px] bg-chassis-alt border-l-2 border-chassis-edge/40 relative"
          >
            <span className="absolute right-[2px] top-1/2 -translate-y-1/2 h-[3px] w-[3px] rounded-full bg-led-green/70" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PduFace({ outletCount }: { outletCount: number }) {
  const count = Math.min(outletCount, 24);
  return (
    <div className="absolute inset-0 flex items-center gap-[3px] px-2" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex-1 h-[62%] rounded-[2px] bg-surface-0/60 border border-chassis-edge/30 flex items-center justify-center"
        >
          <span className="h-[3px] w-[3px] rounded-full bg-chassis-edge/50" />
        </div>
      ))}
    </div>
  );
}

function UpsFace() {
  return (
    <div className="absolute inset-0 flex items-center justify-between px-3 gap-3" aria-hidden="true">
      <div className="h-[55%] w-16 rounded-[2px] bg-surface-0/70 border border-chassis-edge/30 flex items-center justify-center gap-[3px] px-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <span
            key={i}
            className="flex-1 rounded-[1px] bg-led-green/70"
            style={{ height: `${30 + i * 12}%` }}
          />
        ))}
      </div>
      <div className="flex-1 vr-vents h-1/2 rounded-[2px] opacity-50" />
      <div className="flex flex-col gap-1">
        <span className="vr-led" data-state="green" />
        <span className="vr-led" data-state="amber" />
      </div>
    </div>
  );
}

function BrushFace() {
  return (
    <div className="absolute inset-0 flex items-center px-3" aria-hidden="true">
      <div
        className="flex-1 h-1/2 rounded-[2px] opacity-70"
        style={{
          background:
            "repeating-linear-gradient(90deg, var(--vr-chassis-vent) 0 1px, transparent 1px 3px)",
        }}
      />
    </div>
  );
}

function BlankFace() {
  return (
    <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
      <div className="h-[2px] w-8 rounded-full bg-chassis-edge/25" />
    </div>
  );
}

function ShelfFace() {
  return (
    <div className="absolute inset-0 flex items-end" aria-hidden="true">
      <div className="w-full h-[45%] border-t-2 border-chassis-edge/40 bg-chassis-alt/60" />
    </div>
  );
}

function ScreenFace() {
  return (
    <div className="absolute inset-0 flex items-center px-3 gap-2" aria-hidden="true">
      <div className="h-[70%] flex-1 rounded-[2px] bg-surface-0/80 border border-chassis-edge/30" />
      <div className="h-[55%] w-10 rounded-[2px] bg-chassis-vent/60 border border-chassis-edge/20" />
    </div>
  );
}

function CloudFace({ hue }: { hue: number }) {
  return (
    <div className="absolute inset-0 flex items-center px-3" aria-hidden="true">
      <div
        className="h-[3px] flex-1 rounded-full opacity-40"
        style={{
          background: `repeating-linear-gradient(90deg, oklch(0.75 0.1 ${hue}) 0 6px, transparent 6px 12px)`,
        }}
      />
    </div>
  );
}

function BoxFace({ hue, style }: { hue: number; style: FaceplateStyle }) {
  return (
    <div
      className={cn("absolute inset-0 flex items-center px-2 gap-2")}
      aria-hidden="true"
    >
      <span className="vr-led" data-state="green" />
      <div
        className="flex-1 h-[3px] rounded-full opacity-35"
        style={{ background: `oklch(0.75 0.1 ${hue})` }}
      />
      {style === "board" && (
        <div className="flex gap-[2px]">
          {Array.from({ length: 4 }).map((_, i) => (
            <span key={i} className="h-2 w-1 rounded-[1px] bg-chassis-vent/70" />
          ))}
        </div>
      )}
    </div>
  );
}
