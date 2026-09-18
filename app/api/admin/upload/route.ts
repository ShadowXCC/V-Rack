import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth/session";
import { recordAudit } from "@/lib/auth/audit";
import { storeImage } from "@/lib/media/store";

/**
 * Image upload.
 *
 * A route handler rather than a server action because it takes multipart form
 * data. That means the session check and the origin check are done by hand
 * here — a server action would have got the latter from the framework.
 */
export async function POST(request: Request) {
  const auth = await getAuth();
  if (!auth) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const headerList = await headers();
  const origin = headerList.get("origin");
  const host = headerList.get("host");
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return NextResponse.json(
          { error: "Cross-origin upload refused." },
          { status: 403 },
        );
      }
    } catch {
      return NextResponse.json({ error: "Bad origin." }, { status: 403 });
    }
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Malformed upload." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was sent." }, { status: 400 });
  }

  try {
    const stored = await storeImage(file, String(form.get("altText") ?? ""));
    await recordAudit({
      userId: auth.user.id,
      action: "media.upload",
      targetType: "media",
      targetId: stored.id,
      summary: `Uploaded ${file.name}`,
    });
    return NextResponse.json(stored);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed." },
      { status: 400 },
    );
  }
}
