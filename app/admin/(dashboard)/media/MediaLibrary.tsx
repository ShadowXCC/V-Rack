"use client";

import * as React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { removeMedia, setMediaAltText } from "@/lib/actions/media";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, Notice } from "@/components/ui/Primitives";

export interface MediaItem {
  id: string;
  originalName: string;
  width: number;
  height: number;
  bytes: number;
  altText: string;
  createdAt: string;
}

export function MediaLibrary({ items }: { items: MediaItem[] }) {
  const router = useRouter();
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const fileRef = React.useRef<HTMLInputElement>(null);

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    setError(null);
    setUploading(true);
    try {
      for (const file of files) {
        const body = new FormData();
        body.append("file", file);
        const response = await fetch("/api/admin/upload", {
          method: "POST",
          body,
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error ?? `Upload of ${file.name} failed.`);
        }
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  /**
   * Save the description as the field loses focus.
   *
   * A picture with no alt text reads as its own filename to a screen reader,
   * which is how every image in the lab has been described until now.
   */
  function saveAlt(id: string, altText: string) {
    startTransition(async () => {
      const result = await setMediaAltText({ id, altText });
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const result = await removeMedia({ id });
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <Notice tone="danger">{error}</Notice>}

      <div className="flex justify-end">
        <Button
          variant="primary"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
        >
          <Icon name="upload" size={13} />
          {uploading ? "Uploading…" : "Upload images"}
        </Button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={upload}
        />
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<Icon name="image" size={26} />}
          title="No images yet"
          description="Upload photographs of your racks to show alongside the diagram."
        />
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-lg border border-hairline bg-surface-1 overflow-hidden group"
            >
              <div className="relative aspect-4/3 bg-surface-2">
                <Image
                  src={`/api/media/${item.id}/thumb`}
                  alt={item.altText || item.originalName}
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 50vw, 25vw"
                  className="object-cover"
                />
              </div>
              <div className="p-2">
                <p className="text-[11px] text-ink truncate" title={item.originalName}>
                  {item.originalName}
                </p>
                <input
                  aria-label={`Description of ${item.originalName}`}
                  defaultValue={item.altText}
                  placeholder="Describe this picture"
                  disabled={pending}
                  onBlur={(e) => {
                    if (e.target.value !== item.altText) {
                      saveAlt(item.id, e.target.value);
                    }
                  }}
                  className="mt-1 w-full rounded border border-hairline bg-surface-2 px-1.5 py-1 text-[11px] text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-accent"
                />
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] font-mono text-ink-muted flex-1">
                    {item.width}×{item.height} · {Math.round(item.bytes / 1024)} KB
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(item.id)}
                    disabled={pending}
                    aria-label={`Delete ${item.originalName}`}
                    className="rounded p-1 text-ink-muted hover:text-danger transition-colors"
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
