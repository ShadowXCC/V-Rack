import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadLab } from "@/lib/lab/query";
import { flattenDevices } from "@/lib/lab/types";
import { cablesIn } from "@/lib/lab/wiring";
import {
  CABLE_CATEGORY_INFO,
  isCableCategory,
} from "@/lib/specs/cabling";
import { isNetworkPortKind } from "@/lib/specs/common";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/Primitives";
import { CategoryView } from "../CategoryView";
import { WanEditor } from "../WanEditor";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  return {
    title: isCableCategory(category) ? CABLE_CATEGORY_INFO[category].label : "Cabling",
  };
}

export default async function CablingCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ device?: string; tab?: string }>;
}) {
  const { category } = await params;
  if (!isCableCategory(category)) notFound();
  const { device, tab } = await searchParams;

  const lab = await loadLab();
  const devices = flattenDevices(lab);
  const info = CABLE_CATEGORY_INFO[category];

  return (
    <>
      <SectionHeading
        title={info.label}
        description={info.blurb}
        actions={
          <ButtonLink href={`/admin/cabling?category=${category}`} variant="primary" size="sm">
            <Icon name="cable" size={12} />
            Run cables
          </ButtonLink>
        }
      />
      <CategoryView
        category={category}
        devices={devices}
        cables={cablesIn(lab.cables, category)}
        allCables={lab.cables}
        initialDeviceId={device ?? null}
        initialTab={tab === "ports" ? "ports" : "cables"}
      />

      {category === "network" && (
        <div className="mt-8">
          <SectionHeading
            title="Internet"
            description="What comes into the building, and where it lands."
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
            // A handoff lands on a network port, so power outlets and the like
            // are not offered.
            ports={devices.flatMap((d) =>
              d.ports
                .filter((p) => isNetworkPortKind(p.kind))
                .map((p) => ({ id: p.id, label: p.label, deviceName: d.name })),
            )}
          />
        </div>
      )}
    </>
  );
}
