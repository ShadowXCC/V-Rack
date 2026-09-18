"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { signOutEverywhereElse, signOutSession } from "@/lib/actions/security";
import type { Session } from "@/db/schema";
import { Button } from "@/components/ui/Button";
import { Badge, Notice } from "@/components/ui/Primitives";

/** Signed-in devices, with a way to end any of them. */
export function SessionList({
  sessions,
  currentSessionId,
}: {
  sessions: Session[];
  currentSessionId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  function revoke(sessionId: string) {
    startTransition(async () => {
      const result = await signOutSession({ sessionId });
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  function revokeAll() {
    startTransition(async () => {
      const result = await signOutEverywhereElse({ confirm: true });
      if (result.ok) router.refresh();
      else setError(result.error);
    });
  }

  const others = sessions.filter((s) => s.id !== currentSessionId);

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-1">Signed-in devices</h2>
      <p className="text-xs text-ink-muted mb-4">
        {sessions.length} active session{sessions.length === 1 ? "" : "s"}.
      </p>

      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}

      <ul className="flex flex-col gap-2">
        {sessions.map((session) => (
          <li
            key={session.id}
            className="flex items-center gap-3 rounded border border-hairline bg-surface-1 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink truncate">
                {shortenAgent(session.userAgent)}
              </p>
              <p className="text-[10px] text-ink-muted font-mono">
                {session.ipAddress ?? "local"} · last seen{" "}
                {session.lastSeenAt.toLocaleString()}
              </p>
            </div>
            {session.id === currentSessionId ? (
              <Badge tone="accent">This device</Badge>
            ) : (
              <Button size="sm" onClick={() => revoke(session.id)} disabled={pending}>
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>

      {others.length > 0 && (
        <div className="mt-3">
          <Button variant="danger" size="sm" onClick={revokeAll} disabled={pending}>
            Sign out all {others.length} other device{others.length === 1 ? "" : "s"}
          </Button>
        </div>
      )}
    </section>
  );
}

/** Browsers send a novel; the useful part is the browser and the platform. */
function shortenAgent(agent: string | null): string {
  if (!agent) return "Unknown device";
  const browser =
    /Firefox\/[\d.]+/.exec(agent)?.[0] ??
    /Edg\/[\d.]+/.exec(agent)?.[0] ??
    /Chrome\/[\d.]+/.exec(agent)?.[0] ??
    /Safari\/[\d.]+/.exec(agent)?.[0] ??
    "Unknown browser";
  const platform =
    /\(([^)]+)\)/.exec(agent)?.[1]?.split(";")[0]?.trim() ?? "";
  return platform ? `${browser} on ${platform}` : browser;
}
