import type { Metadata } from "next";
import { softwareCatalog } from "@/lib/catalog";
import { loadLab } from "@/lib/lab/query";
import { flattenDevices } from "@/lib/lab/types";
import { SectionHeading } from "@/components/ui/Primitives";
import { SoftwareEditor } from "./SoftwareEditor";

export const metadata: Metadata = { title: "Software" };

export default async function SoftwareAdmin({
  searchParams,
}: {
  searchParams: Promise<{ device?: string }>;
}) {
  const { device } = await searchParams;
  const lab = await loadLab();

  return (
    <>
      <SectionHeading
        title="Software"
        description="The stack each machine runs — hypervisor, virtual machines, container runtime and the services on top. Nest it the way it actually runs and every other view gets the shape for free."
      />
      <SoftwareEditor
        devices={flattenDevices(lab)}
        racks={lab.racks.map((r) => ({ id: r.id, name: r.name }))}
        catalog={softwareCatalog()}
        initialDeviceId={device ?? null}
      />
    </>
  );
}
