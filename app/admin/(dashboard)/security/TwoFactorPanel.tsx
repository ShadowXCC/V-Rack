"use client";

import * as React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  beginTotpSetup,
  confirmTotpSetup,
  disableTotp,
} from "@/lib/actions/security";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Badge, Notice } from "@/components/ui/Primitives";

/**
 * Two-factor enrolment.
 *
 * The secret is only committed as "enabled" once a code from it has been
 * verified, so an interrupted setup cannot leave the account demanding a code
 * that no authenticator can produce.
 */
export function TwoFactorPanel({
  enabled,
  recoveryCodesLeft,
}: {
  enabled: boolean;
  recoveryCodesLeft: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [setup, setSetup] = React.useState<{
    secret: string;
    qr: string;
  } | null>(null);
  const [token, setToken] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [codes, setCodes] = React.useState<string[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [disabling, setDisabling] = React.useState(false);

  function begin() {
    setError(null);
    startTransition(async () => {
      const result = await beginTotpSetup({});
      if (result.ok) setSetup({ secret: result.data.secret, qr: result.data.qr });
      else setError(result.error);
    });
  }

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await confirmTotpSetup({ token });
      if (result.ok) {
        setCodes(result.data.recoveryCodes);
        setSetup(null);
        setToken("");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function turnOff() {
    setError(null);
    startTransition(async () => {
      const result = await disableTotp({ password });
      if (result.ok) {
        setDisabling(false);
        setPassword("");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <section>
      <div className="flex items-center gap-2 mb-1">
        <h2 className="text-sm font-semibold text-ink">Two-factor authentication</h2>
        <Badge tone={enabled ? "success" : "warning"}>
          {enabled ? "On" : "Off"}
        </Badge>
      </div>
      <p className="text-xs text-ink-muted mb-4 leading-relaxed max-w-prose">
        Worth turning on if this instance is reachable from outside your
        network. Codes are checked entirely on your own server — no third party
        is involved.
      </p>

      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}

      {codes && (
        <Notice tone="warning" title="Save these recovery codes now" className="mb-4">
          <p className="mb-2">
            Each one works once if you lose your authenticator. They are stored
            hashed, so this is the only time they can be shown.
          </p>
          <ul className="grid grid-cols-2 gap-1 font-mono text-[11px] my-2">
            {codes.map((code) => (
              <li key={code} className="text-ink">
                {code}
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            onClick={() => {
              navigator.clipboard?.writeText(codes.join("\n"));
            }}
          >
            Copy to clipboard
          </Button>
        </Notice>
      )}

      {!enabled && !setup && (
        <Button variant="primary" onClick={begin} disabled={pending}>
          Set up two-factor
        </Button>
      )}

      {setup && (
        <div className="rounded-lg border border-hairline bg-surface-1 p-4 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <Image
              src={setup.qr}
              alt="Two-factor setup QR code"
              width={180}
              height={180}
              unoptimized
              className="rounded border border-hairline bg-white p-1"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink-secondary leading-relaxed mb-2">
                Scan this with your authenticator app, or enter the key by hand:
              </p>
              <code className="block text-[11px] font-mono text-ink break-all bg-surface-2 rounded px-2 py-1.5 border border-hairline">
                {setup.secret}
              </code>
            </div>
          </div>

          <Field
            label="Enter the six-digit code to confirm"
            htmlFor="totp-confirm"
          >
            <Input
              id="totp-confirm"
              inputMode="numeric"
              maxLength={6}
              mono
              placeholder="000000"
              value={token}
              onChange={(e) => setToken(e.target.value.replace(/\D/g, ""))}
            />
          </Field>

          <div className="flex gap-2 justify-end">
            <Button onClick={() => setSetup(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={confirm}
              disabled={pending || token.length !== 6}
            >
              Turn on
            </Button>
          </div>
        </div>
      )}

      {enabled && (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-ink-muted">
            {recoveryCodesLeft} recovery code
            {recoveryCodesLeft === 1 ? "" : "s"} remaining. Enter one in place of
            the six-digit code on the sign-in page.
          </p>
          {recoveryCodesLeft === 0 && (
            <Notice tone="warning">
              No recovery codes left. Turn two-factor off and on again to get a
              new set, or losing your authenticator will lock you out.
            </Notice>
          )}
          {disabling ? (
            <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 flex flex-col gap-3">
              <Field label="Confirm with your password" htmlFor="totp-pw">
                <Input
                  id="totp-pw"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <div className="flex gap-2 justify-end">
                <Button onClick={() => setDisabling(false)}>Cancel</Button>
                <Button variant="danger" onClick={turnOff} disabled={pending}>
                  Turn off two-factor
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button variant="danger" onClick={() => setDisabling(true)}>
                Turn off two-factor
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
