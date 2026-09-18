"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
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
