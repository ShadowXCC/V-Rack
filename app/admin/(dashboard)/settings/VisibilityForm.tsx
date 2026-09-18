"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { saveVisibility } from "@/lib/actions/content";
import {
  PUBLIC_POLICY_LABELS,
  type PublicPolicy,
} from "@/lib/lab/policy";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Primitives";

/**
 * What anonymous visitors can see.
 *
 * Every toggle here is applied on the server before the page is rendered, so a
 * hidden field is genuinely absent from what the browser receives rather than
 * merely not displayed.
 */
export function VisibilityForm({ policy }: { policy: PublicPolicy }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [draft, setDraft] = React.useState(policy);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const keys = Object.keys(PUBLIC_POLICY_LABELS) as (keyof PublicPolicy)[];
  const hiddenCount = keys.filter((key) => draft[key]).length;

  function submit() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await saveVisibility({ policy: draft });
      if (result.ok) {
        setMessage("Saved. The public site reflects this immediately.");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-1">Public visibility</h2>
      <p className="text-xs text-ink-muted mb-4 leading-relaxed max-w-prose">
        The page that shows off your hardware is also an inventory of it. These
        switches decide what a stranger sees. Anything switched on is removed on
        the server — it never reaches the browser at all, so there is nothing to
        find in the page source.
      </p>

      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
      {message && <Notice tone="success" className="mb-3">{message}</Notice>}

      <div className="flex flex-col gap-3">
        {keys.map((key) => {
          const meta = PUBLIC_POLICY_LABELS[key];
          return (
            <Toggle
              key={key}
              checked={draft[key]}
              onChange={(value) =>
                setDraft((current) => ({ ...current, [key]: value }))
              }
              label={`Hide ${meta.label.toLowerCase()}`}
              hint={meta.help}
            />
          );
        })}
      </div>

      <div className="flex items-center gap-3 mt-5">
        <p className="text-[11px] text-ink-muted flex-1">
          {hiddenCount} of {keys.length} categories hidden from visitors.
        </p>
        <Button variant="primary" onClick={submit} disabled={pending}>
          {pending ? "Saving…" : "Save visibility"}
        </Button>
      </div>
    </section>
  );
}
