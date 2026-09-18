import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { snapshots } from "@/db/schema";
import { labContentSchema } from "@/lib/lab/labFile";
import { SectionHeading } from "@/components/ui/Primitives";
import { TimelineEditor } from "./TimelineEditor";

export const metadata: Metadata = { title: "Timeline" };

export default async function TimelineAdmin() {
  const rows = await db
    .select()
    .from(snapshots)
    .orderBy(desc(snapshots.occurredAt))
    .all();

  // The payload is only summarised here; the full blob stays on the server.
  const eras = rows.map((era) => {
    const parsed = labContentSchema.safeParse(
      (era.payload as { lab?: unknown })?.lab ?? era.payload,
    );
    return {
      id: era.id,
      label: era.label,
      occurredAt: era.occurredAt.toISOString(),
      summaryMarkdown: era.summaryMarkdown,
      isPublic: era.isPublic,
      deviceCount: parsed.success ? parsed.data.devices.length : 0,
      rackCount: parsed.success ? parsed.data.racks.length : 0,
      readable: parsed.success,
    };
  });

  return (
    <>
      <SectionHeading
        title="Timeline"
        description="Eras of the lab. Capture where things stand today, or write in an era from before you used V-Rack — dates and contents are both yours to set."
      />
      <TimelineEditor eras={eras} />
    </>
  );
}
