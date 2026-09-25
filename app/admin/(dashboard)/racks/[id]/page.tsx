import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogModels } from "@/lib/catalog";
import { loadLab } from "@/lib/lab/query";
import { rackFormFactor } from "@/lib/specs/rackTypes";
import { Icon } from "@/components/ui/Icon";
import { LocationEditor } from "@/components/editor/LocationEditor";
import { RackEditor } from "@/components/editor/RackEditor";
import { RackSettingsForm } from "./RackSettingsForm";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (id === "new") return { title: "New rack" };
  const lab = await loadLab();
  const rack = lab.racks.find((r) => r.id === id);
  return { title: rack ? rack.name : "Rack" };
}

export default async function RackEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ device?: string }>;
}) {
  const { id } = await params;
  // The racks index links straight to a device, the same way the network and
  // software pages are linked to one.
  const { device } = await searchParams;
  const lab = await loadLab();

  if (id === "new") {
    return (
      <>
        <Breadcrumb label="New rack" />
        <RackSettingsForm rack={null} zones={lab.zones} />
      </>
    );
  }

  // Devices that belong to no container at all. They have no row to be found
  // by, so the id is a literal — the racks index links straight here.
  if (id === "loose") {
    return (
      <>
        <Breadcrumb label="Not in anything" />
        <LocationEditor
          location={null}
          devices={lab.looseDevices}
          models={catalogModels()}
          note="Hardware that is part of the lab but not in a rack or a location. Give it one, or leave it here. Drag a row to reorder it."
          initialDeviceId={device ?? null}
        />
      </>
    );
  }

  const rack = lab.racks.find((entry) => entry.id === id);
  if (!rack) notFound();

  const form = rackFormFactor(rack.formFactor);
  const topLocation = lab.racks.find((r) => r.sitsOnRackId === rack.id) ?? null;

  return (
    <>
      <Breadcrumb label={rack.name} />

      {form.kind === "rack" ? (
        <RackEditor
          rack={rack}
          topLocation={topLocation}
          models={catalogModels()}
          settings={<RackSettingsForm rack={rack} zones={lab.zones} />}
          initialDeviceId={device ?? null}
        />
      ) : (
        <LocationEditor
          location={rack}
          devices={rack.devices}
          models={catalogModels()}
          note={
            form.layout === "surface"
              ? `${form.label} has no rack units. Drag something from the catalogue onto the surface, and drag what is on it to rearrange.`
              : `${form.label} has no rack units, so what is here is a list rather than a set of positions. Drag a row to reorder it.`
          }
          settings={<RackSettingsForm rack={rack} zones={lab.zones} />}
          initialDeviceId={device ?? null}
        />
      )}
    </>
  );
}

function Breadcrumb({ label }: { label: string }) {
  return (
    <nav className="flex items-center gap-1.5 text-xs text-ink-muted mb-4">
      <Link href="/admin/racks" className="hover:text-accent transition-colors">
        Racks
      </Link>
      <Icon name="chevronRight" size={11} />
      <span className="text-ink">{label}</span>
    </nav>
  );
}
