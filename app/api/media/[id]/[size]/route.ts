import { NextResponse } from "next/server";
import { readMedia } from "@/lib/media/store";

/**
 * Serves an uploaded image.
 *
 * Public by design — these are pictures of racks meant to be shown — but the
 * path is validated in `readMedia` so an id can never escape the uploads
 * directory.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; size: string }> },
) {
  const { id, size } = await params;
  if (size !== "large" && size !== "thumb") {
    return new NextResponse("Not found", { status: 404 });
  }

  const buffer = await readMedia(id, size);
  if (!buffer) return new NextResponse("Not found", { status: 404 });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "image/webp",
      // Content at a given id never changes — a new upload gets a new id.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
