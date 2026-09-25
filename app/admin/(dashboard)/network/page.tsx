import type { Metadata } from "next";
import { loadLab } from "@/lib/lab/query";
import { flattenDevices } from "@/lib/lab/types";
import { SectionHeading } from "@/components/ui/Primitives";
import { isNetworkPortKind } from "@/lib/specs/common";
import { NetworkEditor } from "./NetworkEditor";
import { WanEditor } from "./WanEditor";

export const metadata: Metadata = { title: "Network" };

export default async function NetworkAdmin({
  searchParams,
}: {
  searchParams: Promise<{ device?: string }>;
}) {
  const { device } = await searchParams;
  const lab = await loadLab();
  const devices = flattenDevices(lab);

  // A handoff lands on a network port, so power outlets and the like are not
  // offered. Labelled with the device here, where the flattened list already is.
  const handoffPorts = devices.flatMap((d) =>
    d.ports
      .filter((p) => isNetworkPortKind(p.kind))
      .map((p) => ({ id: p.id, label: p.label, deviceName: d.name })),
  );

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

      <div className="mt-8">
        <SectionHeading
          title="Internet"
          description="What comes into the building, and where it lands. Speeds roll up into the lab statistics."
        />
        <WanEditor
          links={lab.wanLinks.map((w) => ({
            id: w.id,
            name: w.name,
            provider: w.provider,
            medium: w.medium,
            downMbps: w.downMbps,
            upMbps: w.upMbps,
            staticIp: w.staticIp,
            monthlyCostCents: w.monthlyCostCents,
            handoffPortId: w.handoffPortId,
            notes: w.notes,
            isPublic: w.isPublic,
          }))}
          ports={handoffPorts}
        />
      </div>
    </>
  );
}
