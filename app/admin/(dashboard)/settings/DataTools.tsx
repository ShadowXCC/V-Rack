"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  exportLab,
  importLab,
  loadDemoLab,
  previewLab,
  wipeLab,
} from "@/lib/actions/content";
import { Button } from "@/components/ui/Button";
import { Field, Input, Toggle } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Primitives";

/** What `previewLab` reports about a file that has not been applied yet. */
type LabPreview = {
  incoming: {
    zones: number;
    racks: number;
    devices: number;
    ports: number;
    cables: number;
    workloads: number;
    wanLinks: number;
    pages: number;
  };
  existing: { zones: number; racks: number; devices: number; pages: number };
  images: number;
  hasSettings: boolean;
  exportedAt: string | undefined;
};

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

  /**
   * The file waiting to be confirmed, and what it would do.
   *
   * An import replaces the whole lab. It used to do that the moment a file was
   * chosen, with no idea what was in it.
   */
  const [staged, setStaged] = React.useState<{
    json: string;
    name: string;
    preview: LabPreview;
  } | null>(null);
  const [applySettings, setApplySettings] = React.useState(false);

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
        const result = await previewLab({ json });
        if (result.ok) {
          setStaged({ json, name: file.name, preview: result.data });
          setApplySettings(false);
        } else {
          setError(result.error);
        }
      });
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  function confirmImport() {
    if (!staged) return;
    const { json } = staged;
    startTransition(async () => {
      const result = await importLab({ json, applySettings });
      if (result.ok) {
        const { racks, devices, unplaced, media, mediaSkipped } = result.data;
        const plural = (n: number, one: string, many = `${one}s`) =>
          n === 1 ? one : many;
        setMessage(
          `Imported ${racks} racks and ${devices} devices. The previous lab ` +
            `was saved to the timeline first.` +
            (media > 0 ? ` ${media} ${plural(media, "image")} restored.` : "") +
            (mediaSkipped > 0
              ? ` ${mediaSkipped} ${plural(mediaSkipped, "image")} could not be ` +
                `read from the file, so ${plural(mediaSkipped, "that picture is", "those pictures are")} missing.`
              : "") +
            (unplaced > 0
              ? ` ${unplaced} ${plural(unplaced, "device")} overlapped ` +
                `something and came in unmounted — give ${unplaced === 1 ? "it" : "them"} a position in the rack editor.`
              : ""),
        );
        setStaged(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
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

      {/* An import replaces the whole lab, so it asks first and says what it
          found. `summarizeContent` was written for this summary and had no
          caller, so the old screen replaced everything on a single click. */}
      {staged && (
        <div className="rounded-lg border border-warning/40 bg-warning/5 p-4 mb-6 flex flex-col gap-3">
          <h3 className="text-xs font-semibold text-ink">
            Import {staged.name}?
          </h3>
          <p className="text-xs text-ink-secondary leading-relaxed max-w-prose">
            This replaces the lab that is here now. The current one is captured
            to the timeline first, so there is a way back.
            {staged.preview.exportedAt
              ? ` The file was exported on ${new Date(
                  staged.preview.exportedAt,
                ).toLocaleDateString()}.`
              : ""}
          </p>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <Swap label="Racks" from={staged.preview.existing.racks} to={staged.preview.incoming.racks} />
            <Swap label="Devices" from={staged.preview.existing.devices} to={staged.preview.incoming.devices} />
            <Swap label="Zones" from={staged.preview.existing.zones} to={staged.preview.incoming.zones} />
            <Swap label="Write-ups" from={staged.preview.existing.pages} to={staged.preview.incoming.pages} />
          </dl>

          <p className="text-[11px] text-ink-muted font-mono">
            {staged.preview.incoming.ports} ports ·{" "}
            {staged.preview.incoming.cables} cables ·{" "}
            {staged.preview.incoming.workloads} workloads ·{" "}
            {staged.preview.incoming.wanLinks} internet connections ·{" "}
            {staged.preview.images} images
          </p>

          {staged.preview.hasSettings ? (
            <Toggle
              checked={applySettings}
              onChange={setApplySettings}
              label="Also restore the site settings from this file"
              hint="The title, the theme, the kiosk timings and the privacy switches. Off by default, so importing someone else's lab does not take over your site."
            />
          ) : (
            <p className="text-[11px] text-ink-muted">
              This file carries no settings, so yours are untouched.
            </p>
          )}

          <div className="flex gap-2">
            <Button variant="primary" onClick={confirmImport} disabled={pending}>
              {pending ? "Importing…" : "Replace the lab"}
            </Button>
            <Button onClick={() => setStaged(null)} disabled={pending}>
              Cancel
            </Button>
          </div>
        </div>
      )}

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

/** One "12 → 34" row in the import summary. */
function Swap({
  label,
  from,
  to,
}: {
  label: string;
  from: number;
  to: number;
}) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-ink-muted">
        {label}
      </dt>
      <dd className="font-mono text-ink">
        {from} <span className="text-ink-muted">→</span>{" "}
        <span className={to === from ? undefined : "text-accent"}>{to}</span>
      </dd>
    </div>
  );
}
