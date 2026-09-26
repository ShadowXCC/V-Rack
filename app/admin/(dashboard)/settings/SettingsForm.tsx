"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { saveSettings } from "@/lib/actions/content";
import type { LabSettings } from "@/lib/lab/types";
import { Button } from "@/components/ui/Button";
import { Field, FieldGroup, Input, Select, Toggle } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Primitives";

export function SettingsForm({ settings }: { settings: LabSettings }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [draft, setDraft] = React.useState({
    siteTitle: settings.siteTitle,
    ownerName: settings.ownerName,
    tagline: settings.tagline,
    ownerUrl: settings.ownerUrl,
    defaultTheme: settings.defaultTheme,
    kioskEnabled: settings.kioskEnabled,
    kioskDwellMs: settings.kioskDwellMs,
    kioskIdleMs: settings.kioskIdleMs,
    topologyExportEnabled: settings.topologyExportEnabled,
    energyCostPerKwh: settings.energyCostPerKwh,
    currency: settings.currency,
  });

  function set<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await saveSettings(draft);
      if (result.ok) {
        setMessage("Saved.");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-4">Site</h2>

      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
      {message && <Notice tone="success" className="mb-3">{message}</Notice>}

      <div className="flex flex-col gap-6">
        <FieldGroup title="Identity">
          <Field label="Site name" htmlFor="s-title" required>
            <Input
              id="s-title"
              value={draft.siteTitle}
              onChange={(e) => set("siteTitle", e.target.value)}
            />
          </Field>
          <Field label="Tagline" htmlFor="s-tag" hint="Shown under the title.">
            <Input
              id="s-tag"
              value={draft.tagline}
              onChange={(e) => set("tagline", e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Your name" htmlFor="s-owner">
              <Input
                id="s-owner"
                value={draft.ownerName}
                onChange={(e) => set("ownerName", e.target.value)}
              />
            </Field>
            <Field
              label="Your site"
              htmlFor="s-ownerurl"
              hint="Linked from the footer."
            >
              <Input
                id="s-ownerurl"
                value={draft.ownerUrl}
                placeholder="https://"
                onChange={(e) => set("ownerUrl", e.target.value)}
              />
            </Field>
          </div>
        </FieldGroup>

        <FieldGroup title="Appearance">
          <Field label="Default theme" htmlFor="s-theme">
            <Select
              id="s-theme"
              value={draft.defaultTheme}
              onChange={(e) =>
                set("defaultTheme", e.target.value as "dark" | "light")
              }
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </Select>
          </Field>
          <Toggle
            checked={draft.kioskEnabled}
            onChange={(value) => set("kioskEnabled", value)}
            label="Offer the auto-touring kiosk mode"
            hint="Adds a play button to the rack page that cycles through everything — for a wall-mounted display."
          />
          {draft.kioskEnabled && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Seconds on each item" htmlFor="s-dwell">
                <Input
                  id="s-dwell"
                  type="number"
                  min={1}
                  max={120}
                  mono
                  value={Math.round(draft.kioskDwellMs / 1000)}
                  onChange={(e) =>
                    set("kioskDwellMs", Math.max(1, Number(e.target.value)) * 1000)
                  }
                />
              </Field>
              {/* The stored value has always been here with nothing reading it,
                  so a wall display never started itself. */}
              <Field
                label="Start itself after"
                htmlFor="s-idle"
                hint="Seconds of no input. 0 to only ever start it by hand."
              >
                <Input
                  id="s-idle"
                  type="number"
                  min={0}
                  max={3600}
                  mono
                  value={Math.round(draft.kioskIdleMs / 1000)}
                  onChange={(e) =>
                    set("kioskIdleMs", Math.max(0, Number(e.target.value)) * 1000)
                  }
                />
              </Field>
            </div>
          )}
        </FieldGroup>

        <FieldGroup
          title="Network map"
          description="The diagram on the Network page, drawn from your cabling."
        >
          <Toggle
            checked={draft.topologyExportEnabled}
            onChange={(value) => set("topologyExportEnabled", value)}
            label="Let visitors download the network map"
            hint="Adds SVG, PNG and print buttons to the Network page. The exported file contains only what the page already shows — anything hidden by your visibility settings is left out of it too."
          />
        </FieldGroup>

        <FieldGroup
          title="Running costs"
          description="Used to turn the lab's idle draw into a monthly figure."
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cost per kWh" htmlFor="s-kwh">
              <Input
                id="s-kwh"
                type="number"
                step="0.01"
                min={0}
                mono
                value={draft.energyCostPerKwh}
                onChange={(e) =>
                  set("energyCostPerKwh", Number(e.target.value))
                }
              />
            </Field>
            <Field label="Currency" htmlFor="s-cur" hint="Three-letter code.">
              <Input
                id="s-cur"
                maxLength={3}
                mono
                value={draft.currency}
                onChange={(e) =>
                  set("currency", e.target.value.toUpperCase())
                }
              />
            </Field>
          </div>
        </FieldGroup>

        <div className="flex justify-end">
          <Button variant="primary" onClick={submit} disabled={pending}>
            {pending ? "Saving…" : "Save settings"}
          </Button>
        </div>
      </div>
    </section>
  );
}
