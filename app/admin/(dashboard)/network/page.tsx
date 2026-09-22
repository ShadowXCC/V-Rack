import type { Metadata } from "next";
import { loadLab } from "@/lib/lab/query";
import { flattenDevices } from "@/lib/lab/types";
import { SectionHeading } from "@/components/ui/Primitives";
import { NetworkEditor } from "./NetworkEditor";

export const metadata: Metadata = { title: "Network" };

export default async function NetworkAdmin({
  searchParams,
}: {
  searchParams: Promise<{ device?: string }>;
}) {
  const { device } = await searchParams;
  const lab = await loadLab();
  const devices = flattenDevices(lab);

  return (
    <>
      <SectionHeading
        title="Network"
        description="Ports are what cables plug into, and cables are what the topology view and the power budget are built from."
      />
      <NetworkEditor
        devices={devices}
        cables={lab.cables}
        racks={lab.racks.map((r) => ({ id: r.id, name: r.name }))}
        initialDeviceId={device ?? null}
      />
    </>
  );
}
