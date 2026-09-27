"use client";

import * as React from "react";
import type { CableCategory } from "@/lib/specs/cabling";
import type { LabCable, LabDevice } from "@/lib/lab/types";
import { CableTable } from "@/components/cabling/CableTable";
import { PortsPanel } from "@/components/cabling/PortsPanel";
import { TabBar } from "@/components/ui/Tabs";

type Tab = "cables" | "ports";

/** A category's cables, and the ports they plug into. */
export function CategoryView({
  category,
  devices,
  cables,
  allCables,
  initialDeviceId,
  initialTab,
}: {
  category: CableCategory;
  devices: LabDevice[];
  /** This category's cables. */
  cables: LabCable[];
  /** Every cable, since a port's room counts whatever is in it. */
  allCables: LabCable[];
  initialDeviceId: string | null;
  initialTab: Tab;
}) {
  const [tab, setTab] = React.useState<Tab>(initialTab);

  // A link to `?tab=ports` from elsewhere lands on the right tab even when
  // this page is already open.
  const [urlTab, setUrlTab] = React.useState(initialTab);
  if (urlTab !== initialTab) {
    setUrlTab(initialTab);
    setTab(initialTab);
  }

  return (
    <>
      <TabBar
        tabs={[
          ["cables", `Cables (${cables.length})`],
          ["ports", "Ports"],
        ]}
        value={tab}
        onChange={setTab}
        className="mb-4"
      />
      {tab === "cables" ? (
        <CableTable
          category={category}
          cables={cables}
          devices={devices}
          initialDeviceId={initialDeviceId}
        />
      ) : (
        <PortsPanel
          category={category}
          devices={devices}
          cables={allCables}
          initialDeviceId={initialDeviceId}
        />
      )}
    </>
  );
}
