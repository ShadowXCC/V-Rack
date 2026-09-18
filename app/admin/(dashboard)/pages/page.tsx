import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { pages } from "@/db/schema";
import { SectionHeading } from "@/components/ui/Primitives";
import { PagesEditor } from "./PagesEditor";

export const metadata: Metadata = { title: "Write-ups" };

export default async function PagesAdmin() {
  const rows = await db.select().from(pages).orderBy(asc(pages.sortOrder)).all();

  return (
    <>
      <SectionHeading
        title="Write-ups"
        description="The pages where you explain the lab — why you chose what you chose, what you would do differently, whatever you want to talk about."
      />
      <PagesEditor pages={rows} />
    </>
  );
}
