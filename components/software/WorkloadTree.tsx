import * as React from "react";
import type { LabWorkload } from "@/lib/lab/types";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/ui/Icon";
import { Led } from "@/components/ui/Primitives";

/**
 * A software stack, drawn the way it runs.
 *
 * Deliberately not a client component: it is pure presentation, so the public
 * software page renders it on the server and ships no JavaScript for it. The
 * floor panel is a client component and can import it either way.
 */

const WORKLOAD_TONE: Record<LabWorkload["kind"], string> = {
  os: "text-led-blue",
  hypervisor: "text-accent",
  vm: "text-led-green",
  container: "text-led-amber",
  service: "text-ink-secondary",
};

export function WorkloadTree({
  workloads,
  depth = 0,
}: {
  workloads: LabWorkload[];
  depth?: number;
}) {
  return (
    <ul
      className={cn(
        "flex flex-col gap-1",
        depth > 0 && "ml-3 pl-2 border-l border-hairline mt-1",
      )}
    >
      {workloads.map((workload) => {
        // Blanked to "" by the visibility policy when management URLs are
        // hidden, so this doubles as the policy check.
        const name = workload.url ? (
          <a
            href={workload.url}
            target="_blank"
            rel="noreferrer noopener"
            className="text-xs text-ink truncate hover:text-accent transition-colors inline-flex items-baseline gap-1"
          >
            {workload.name}
            <Icon name="external" size={10} className="shrink-0" />
          </a>
        ) : (
          <span className="text-xs text-ink truncate">{workload.name}</span>
        );

        const meta = [
          workload.role,
          workload.vcpu ? `${workload.vcpu} vCPU` : null,
          workload.ramMb ? `${(workload.ramMb / 1024).toFixed(0)} GB` : null,
          workload.diskGb ? `${workload.diskGb} GB disk` : null,
        ].filter(Boolean);

        return (
          <li key={workload.id}>
            <div className="flex items-baseline gap-2 min-w-0">
              <Led
                state={
                  workload.kind === "vm"
                    ? "green"
                    : workload.kind === "container"
                      ? "amber"
                      : "blue"
                }
              />
              {name}
              {workload.version && (
                <span className="text-[10px] font-mono text-ink-muted shrink-0">
                  {workload.version}
                </span>
              )}
              <span
                className={cn(
                  "text-[9px] uppercase tracking-wide shrink-0 ml-auto",
                  WORKLOAD_TONE[workload.kind],
                )}
              >
                {workload.kind}
              </span>
            </div>
            {meta.length > 0 && (
              <p className="text-[10px] text-ink-muted ml-4 mt-0.5 truncate">
                {meta.join(" · ")}
              </p>
            )}
            {workload.children.length > 0 && (
              <WorkloadTree workloads={workload.children} depth={depth + 1} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
