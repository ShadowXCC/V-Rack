import type { Metadata } from "next";
import { listMedia } from "@/lib/media/store";
import { SectionHeading } from "@/components/ui/Primitives";
import { MediaLibrary } from "./MediaLibrary";

export const metadata: Metadata = { title: "Media" };

export default async function MediaAdmin() {
  const items = await listMedia();

  return (
    <>
      <SectionHeading
        title="Media"
        description="Photographs of your racks and hardware. Uploads are re-encoded on the way in, which strips EXIF — including the GPS coordinates most phones attach."
      />
      <MediaLibrary
        items={items.map((item) => ({
          id: item.id,
          originalName: item.originalName,
          width: item.width,
          height: item.height,
          bytes: item.bytes,
          altText: item.altText,
          createdAt: item.createdAt.toISOString(),
        }))}
      />
    </>
  );
}
