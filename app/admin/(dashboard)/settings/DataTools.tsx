"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  exportLab,
  importLab,
  loadDemoLab,
  wipeLab,
} from "@/lib/actions/content";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";

/**
 * Backup, restore and the danger zone.
 *
 * Export produces the same JSON shape the demo lab and every history era use,
 * so a backup is not a special format that only this version can read.
 */
export function DataTools({
  demoSeeded,
  deviceCount,
  rackCount,
}: {
  demoSeeded: boolean;
  deviceCount: number;
  rackCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [wipeConfirm, setWipeConfirm] = React.useState("");
  const fileRef = React.useRef<HTMLInputElement>(null);

  function download() {
    setError(null);
    startTransition(async () => {
      const result = await exportLab({ includeSettings: true });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Built and revoked in the browser: no temporary file is written on the
      // server and nothing leaves the machine.
      const blob = new Blob([result.data.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.data.filename;
      link.click();
      URL.revokeObjectURL(url);
      setMessage(`Downloaded ${result.data.filename}.`);
    });
  }

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);

    const reader = new FileReader();
    reader.onload = () => {
      const json = String(reader.result ?? "");
      startTransition(async () => {
        const result = await importLab({ json, applySettings: false });
        if (result.ok) {
          const { racks, devices, unplaced, media, mediaSkipped } = result.data;
          const plural = (n: number, one: string, many = `${one}s`) =>
            n === 1 ? one : many;
          setMessage(
            `Imported ${racks} racks and ${devices} devices. The previous lab ` +
              `was saved to the timeline first.` +
              (media > 0
                ? ` ${media} ${plural(media, "image")} restored.`
                : "") +
              (mediaSkipped > 0
                ? ` ${mediaSkipped} ${plural(mediaSkipped, "image")} could not be ` +
                  `read from the file, so ${plural(mediaSkipped, "that picture is", "those pictures are")} missing.`
                : "") +
              (unplaced > 0
                ? ` ${unplaced} ${plural(unplaced, "device")} overlapped ` +
                  `something and came in unmounted — give ${unplaced === 1 ? "it" : "them"} a position in the rack editor.`
                : ""),
          );
          router.refresh();
        } else {
          setError(result.error);
        }
      });
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  function seedDemo() {
    startTransition(async () => {
      const result = await loadDemoLab({ confirm: true });
      if (result.ok) {
        setMessage("Demo lab loaded.");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function wipe() {
    startTransition(async () => {
      const result = await wipeLab({ confirm: "DELETE" });
      if (result.ok) {
        setMessage("Cleared. Your write-ups were kept, and a backup is in the timeline.");
        setWipeConfirm("");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-1">Your data</h2>
      <p className="text-xs text-ink-muted mb-4 leading-relaxed max-w-prose">
        Everything lives in a single SQLite file next to the app. Copying that
        file is a complete backup; the export below is the portable version of
        the same thing.
      </p>

      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
      {message && <Notice tone="success" className="mb-3">{message}</Notice>}

      <div className="flex flex-wrap gap-2 mb-6">
        <Button onClick={download} disabled={pending}>
          <Icon name="download" size={13} />
          Export a backup
        </Button>
        <Button onClick={() => fileRef.current?.click()} disabled={pending}>
          <Icon name="upload" size={13} />
          Import a lab file
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={onFile}
        />
        {!demoSeeded && deviceCount === 0 && (
          <Button onClick={seedDemo} disabled={pending}>
            Load the demo lab
          </Button>
        )}
      </div>

      <div className="rounded-lg border border-danger/30 bg-danger/5 p-4">
        <h3 className="text-xs font-semibold text-danger mb-1">Danger zone</h3>
        <p className="text-xs text-ink-secondary mb-3 leading-relaxed">
          {demoSeeded
            ? "This instance is still showing the demo lab. Clearing it removes every rack and device so you can start on your own."
            : `Removes all ${rackCount} racks and ${deviceCount} devices.`}{" "}
          Your write-ups are kept, and the current state is saved to the timeline
          first so this is undoable.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <Field
            label="Type DELETE to confirm"
            htmlFor="wipe"
            className="flex-1 min-w-48"
          >
            <Input
              id="wipe"
              mono
              value={wipeConfirm}
              placeholder="DELETE"
              onChange={(e) => setWipeConfirm(e.target.value)}
            />
          </Field>
          <Button
            variant="danger"
            onClick={wipe}
            disabled={pending || wipeConfirm !== "DELETE"}
          >
            Clear the lab
          </Button>
        </div>
      </div>
    </section>
  );
}
