import { describe, expect, it } from "vitest";
import { wouldCycle } from "@/lib/lab/workloadCycle";
import { buildDemoLab } from "@/lib/demo/demoLab";

/**
 * A stack nested inside itself has no root, and `loadLab` only ever promotes
 * rows without a resolvable parent. So a cycle does not render oddly — it
 * removes itself and everything under it from every view at once, while the
 * rows stay in SQLite with nothing left to click.
 */

// The demo's hypervisor: Proxmox > TrueNAS > SMB, and Proxmox > Ubuntu >
// Docker > Jellyfin. A real tree, several levels deep.
const rows = buildDemoLab()
  .lab.workloads.filter((w) => w.deviceId === "d-r730")
  .map((w) => ({ id: w.id, parentId: w.parentWorkloadId ?? null }));

describe("workload cycles", () => {
  it("allows moving something onto the hardware", () => {
    expect(wouldCycle(rows, "w-docker", null)).toBe(false);
  });

  it("allows moving something sideways", () => {
    // Jellyfin from Docker to the VM hosting it.
    expect(wouldCycle(rows, "w-jellyfin", "w-docker-vm")).toBe(false);
  });

  it("allows moving something deeper", () => {
    // SMB shares under Docker: a different branch, not its own.
    expect(wouldCycle(rows, "w-smb", "w-docker")).toBe(false);
  });

  it("catches a direct swap with its own child", () => {
    expect(wouldCycle(rows, "w-pve", "w-truenas")).toBe(true);
  });

  it("catches a loop several levels down", () => {
    // Proxmox under Jellyfin, which is three levels beneath it.
    expect(wouldCycle(rows, "w-pve", "w-jellyfin")).toBe(true);
  });

  it("catches something made its own parent", () => {
    expect(wouldCycle(rows, "w-docker", "w-docker")).toBe(true);
  });

  it("terminates on data that is already looped", () => {
    // Nothing should be able to hang here, however the rows got that way.
    const looped = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
    ];
    expect(wouldCycle(looped, "c", "a")).toBe(false);
  });
});
