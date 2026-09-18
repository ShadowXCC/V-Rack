import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogModels } from "@/lib/catalog";
import { loadLab } from "@/lib/lab/query";
import { rackFormFactor } from "@/lib/specs/rackTypes";
import { Icon } from "@/components/ui/Icon";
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
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const lab = await loadLab();

  if (id === "new") {
    return (
      <>
        <Breadcrumb label="New rack" />
        <RackSettingsForm rack={null} zones={lab.zones} />
      </>
    );
  }

  const rack = lab.racks.find((entry) => entry.id === id);
  if (!rack) notFound();

  const form = rackFormFactor(rack.formFactor);

  return (
    <>
      <Breadcrumb label={rack.name} />

      {form.layout === "u" ? (
        <RackEditor rack={rack} models={catalogModels()} />
      ) : (
        <p className="text-sm text-ink-muted mb-6">
          {form.label} racks have no rack units, so devices are managed as a
          list rather than placed by position.
        </p>
      )}

      <div className="mt-8 pt-6 border-t border-hairline">
        <RackSettingsForm rack={rack} zones={lab.zones} />
      </div>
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
