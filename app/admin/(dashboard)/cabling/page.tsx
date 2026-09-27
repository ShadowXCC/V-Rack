import type { Metadata } from "next";
import { loadLab } from "@/lib/lab/query";
import { isCableCategory } from "@/lib/specs/cabling";
import { CablingEditor } from "@/components/cabling/CablingEditor";

export const metadata: Metadata = { title: "Cabling" };

export default async function CablingEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  const lab = await loadLab();

  return (
    <CablingEditor
      lab={lab}
      initialCategory={category && isCableCategory(category) ? category : "network"}
    />
  );
}
