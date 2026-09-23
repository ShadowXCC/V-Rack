import { cn } from "@/lib/cn";

/**
 * The surface itself — a table top, or the floor line.
 *
 * Small enough to have been copied into the editor, and exactly the kind of
 * thing that then quietly stops matching: shared so a desk drawn while you are
 * editing it and the same desk on the public floor are the same picture.
 */
export function SurfaceBar({ formFactor }: { formFactor: string }) {
  const isFloor = formFactor === "freestanding";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "mt-3 h-1.5 rounded-full",
        isFloor
          ? "bg-transparent border-t-2 border-dashed border-hairline-strong"
          : "bg-chassis border border-chassis-edge/30",
      )}
    />
  );
}
