import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { loadLab } from "@/lib/lab/query";
import { flattenDevices } from "@/lib/lab/types";
import { SectionHeading } from "@/components/ui/Primitives";
import { SettingsForm } from "./SettingsForm";
import { VisibilityForm } from "./VisibilityForm";
import { DataTools } from "./DataTools";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const settings = await getSettings();
  const lab = await loadLab();

  return (
    <>
      <SectionHeading
        title="Settings"
        description="How the site presents itself, what visitors are allowed to see, and where your data goes."
      />

      <div className="flex flex-col gap-10 max-w-2xl">
        <SettingsForm settings={settings} />
        <hr className="border-hairline" />
        <VisibilityForm policy={settings.publicPolicy} />
        <hr className="border-hairline" />
        <DataTools
          demoSeeded={settings.demoSeeded}
          deviceCount={flattenDevices(lab).length}
          rackCount={lab.racks.length}
        />
      </div>
    </>
  );
}
