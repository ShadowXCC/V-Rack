import "server-only";

import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Metadata, type Sharp } from "sharp";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { media } from "@/db/schema";
import { UPLOADS_DIR, ensureDataDir } from "@/lib/env";
import { newId } from "@/lib/id";

/**
 * Image uploads.
 *
 * Files are re-encoded rather than stored as received. That is the whole point:
 * an uploaded file is untrusted, and decoding it with sharp and writing out a
 * fresh WebP means whatever was in the original container — EXIF with GPS
 * coordinates, a polyglot payload, a decompression bomb — does not survive.
 * Photographs of a homelab very often carry the owner's home location in EXIF,
 * so dropping metadata is a privacy feature, not just a size saving.
 */

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);

/** Long edge of each stored size. */
const SIZES = { large: 1600, thumb: 400 } as const;

export interface StoredMedia {
  id: string;
  width: number;
  height: number;
  bytes: number;
}

export async function storeImage(
  file: File,
  altText = "",
): Promise<StoredMedia> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error(
      "That file type is not supported. Use JPEG, PNG, WebP, AVIF or GIF.",
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `That file is larger than ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB.`,
    );
  }

  const input = Buffer.from(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(input).digest("hex");

  // Re-uploading the same picture should not fill the volume with copies.
  const existing = await db
    .select()
    .from(media)
    .where(eq(media.sha256, sha256))
    .get();
  if (existing) {
    return {
      id: existing.id,
      width: existing.width,
      height: existing.height,
      bytes: existing.bytes,
    };
  }

  const id = newId();
  const written = await writeRenditions(id, input);

  await db.insert(media).values({
    id,
    originalName: file.name.slice(0, 200),
    mimeType: "image/webp",
    width: written.width,
    height: written.height,
    bytes: written.bytes,
    sha256,
    altText,
  });

  return { id, ...written };
}

/**
 * Decode an image and write both renditions for `id`.
 *
 * Shared by an upload and an import, because both are untrusted bytes that have
 * to be re-encoded rather than stored as received.
 */
async function writeRenditions(
  id: string,
  input: Buffer,
): Promise<{ width: number; height: number; bytes: number }> {
  let image: Sharp;
  let metadata: Metadata;
  try {
    // `limitInputPixels` refuses a small file that decodes to an enormous
    // bitmap, which is the standard way to turn an image upload into an OOM.
    image = sharp(input, { limitInputPixels: 50_000_000 });
    metadata = await image.metadata();
  } catch {
    throw new Error("That file could not be read as an image.");
  }

  if (!metadata.width || !metadata.height) {
    throw new Error("That image has no readable dimensions.");
  }

  const dir = path.join(UPLOADS_DIR, id);
  ensureDataDir();
  await mkdir(dir, { recursive: true });

  try {
    const large = await sharp(input, { limitInputPixels: 50_000_000 })
      .rotate() // applies the EXIF orientation, then discards the metadata
      .resize({
        width: SIZES.large,
        height: SIZES.large,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    const thumb = await sharp(input, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize({
        width: SIZES.thumb,
        height: SIZES.thumb,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 78 })
      .toBuffer();

    await writeFile(path.join(dir, "large.webp"), large.data);
    await writeFile(path.join(dir, "thumb.webp"), thumb);

    return {
      width: large.info.width,
      height: large.info.height,
      bytes: large.data.byteLength,
    };
  } catch (error) {
    // Never leave a half-written directory behind.
    await rm(dir, { recursive: true, force: true });
    throw error instanceof Error
      ? error
      : new Error("That image could not be processed.");
  }
}

/**
 * Put an exported image back on disk under the id it had.
 *
 * The id is kept because rack and device rows reference it. The bytes go through
 * the same re-encode as an upload: a lab file is hand-editable, so what arrives
 * here is no more trustworthy than what arrives from a browser.
 */
export async function restoreMediaFile(
  id: string,
  base64: string,
): Promise<{ width: number; height: number; bytes: number; sha256: string }> {
  if (!/^[0-9A-Za-z]{6,32}$/.test(id)) {
    throw new Error(`"${id}" is not a usable media id.`);
  }

  const input = Buffer.from(base64, "base64");
  if (input.byteLength === 0) throw new Error("That image is empty.");
  if (input.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(
      `An image in that file is larger than ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB.`,
    );
  }

  const written = await writeRenditions(id, input);
  return {
    ...written,
    // Of the re-encoded bytes, so dedupe still works against later uploads.
    sha256: createHash("sha256").update(input).digest("hex"),
  };
}

export async function readMedia(
  id: string,
  size: "large" | "thumb",
): Promise<Buffer | null> {
  // The id comes from a URL, so it must never be able to walk out of the
  // uploads directory.
  if (!/^[0-9A-Za-z]{6,32}$/.test(id)) return null;

  const file = path.join(UPLOADS_DIR, id, `${size}.webp`);
  const resolved = path.resolve(file);
  if (!resolved.startsWith(path.resolve(UPLOADS_DIR))) return null;

  try {
    return await readFile(resolved);
  } catch {
    return null;
  }
}

export async function deleteMedia(id: string): Promise<void> {
  await db.delete(media).where(eq(media.id, id));
  await rm(path.join(UPLOADS_DIR, id), { recursive: true, force: true });
}

export async function listMedia() {
  return db.select().from(media).all();
}
