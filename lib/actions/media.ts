"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { media } from "@/db/schema";
import { adminAction } from "@/lib/auth/guard";
import { deleteMedia } from "@/lib/media/store";

export const removeMedia = adminAction(
  z.object({ id: z.string() }),
  async (input) => {
    // Racks and devices reference images with ON DELETE SET NULL, so removing
    // one here leaves the things that used it intact and simply unillustrated.
    await deleteMedia(input.id);
    revalidatePath("/", "layout");
    return { id: input.id };
  },
  { name: "media.delete", targetType: "media", targetId: (i) => i.id },
);

/**
 * Describes a picture for someone who cannot see it.
 *
 * The upload route has always accepted `altText` and the column has always been
 * there, but no client sent one and nothing could edit it afterwards — so every
 * `alt` fell back to the original filename, which describes a file rather than
 * a photograph.
 */
export const setMediaAltText = adminAction(
  z.object({ id: z.string(), altText: z.string().trim().max(300) }),
  async (input) => {
    await db
      .update(media)
      .set({ altText: input.altText })
      .where(eq(media.id, input.id));
    revalidatePath("/", "layout");
    return { id: input.id };
  },
  { name: "media.alt", targetType: "media", targetId: (i) => i.id },
);
