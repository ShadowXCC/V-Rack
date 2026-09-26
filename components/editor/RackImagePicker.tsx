"use client";

import * as React from "react";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/**
 * Picks (or uploads) the photograph shown on a rack's or device's panel.
 *
 * Uploading here goes through the same route as the media library, so the
 * image is re-encoded and its EXIF — including the GPS tag a phone attaches —
 * is dropped before it is ever stored. The description is sent with the upload:
 * the route has always read an `altText` field that no client filled in, so
 * every picture described itself by filename.
 */
export function RackImagePicker({
  value,
  onChange,
  subject = "rack",
}: {
  value: string | null;
  onChange: (imageId: string | null) => void;
  /** What the picture is of, for the hint and the upload's description. */
  subject?: string;
}) {
  const [altText, setAltText] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("altText", altText.trim());
      const response = await fetch("/api/admin/upload", { method: "POST", body });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Upload failed.");
      onChange(payload.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  return (
    <div className="flex items-start gap-3">
      <div
        className={cn(
          "relative h-20 w-28 shrink-0 rounded-md border border-hairline overflow-hidden",
          "bg-surface-2 flex items-center justify-center",
        )}
      >
        {value ? (
          <Image
            src={`/api/media/${value}/thumb`}
            alt={altText.trim() || `Photograph of this ${subject}`}
            fill
            unoptimized
            sizes="112px"
            className="object-cover"
          />
        ) : (
          <Icon name="image" size={18} className="text-ink-muted" />
        )}
      </div>

      <div className="min-w-0 flex flex-col gap-2">
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            <Icon name="upload" size={12} />
            {uploading ? "Uploading…" : value ? "Replace" : "Upload a photo"}
          </Button>
          {value && (
            <Button size="sm" variant="danger" onClick={() => onChange(null)}>
              Remove
            </Button>
          )}
        </div>
        <input
          aria-label="Description of the picture"
          value={altText}
          placeholder={`Describe this ${subject}`}
          onChange={(e) => setAltText(e.target.value)}
          className="w-full rounded border border-hairline bg-surface-2 px-1.5 py-1 text-[11px] text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-accent"
        />
        <p className="text-[11px] text-ink-muted leading-relaxed">
          Shown on the {subject}&rsquo;s information panel. Location metadata is
          stripped on upload; the description is what a screen reader reads.
        </p>
        {error && <p className="text-[11px] text-danger">{error}</p>}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={upload}
      />
    </div>
  );
}
