"use client";

import * as React from "react";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

/**
 * Picks (or uploads) the photograph shown on a rack's information panel.
 *
 * Uploading here goes through the same route as the media library, so the
 * image is re-encoded and its EXIF — including the GPS tag a phone attaches —
 * is dropped before it is ever stored.
 */
export function RackImagePicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (imageId: string | null) => void;
}) {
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
            alt="Rack photograph"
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
        <p className="text-[11px] text-ink-muted leading-relaxed">
          Shown on the rack&rsquo;s information panel. Location metadata is
          stripped on upload.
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
