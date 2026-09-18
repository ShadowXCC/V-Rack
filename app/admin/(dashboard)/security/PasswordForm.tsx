"use client";

import * as React from "react";
import { changePassword } from "@/lib/actions/security";
import { Button } from "@/components/ui/Button";
import { Field, Input, Toggle } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Primitives";

export function PasswordForm() {
  const [pending, startTransition] = React.useTransition();
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [signOutOthers, setSignOutOthers] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  function submit() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await changePassword({
        current,
        next,
        confirm,
        signOutOthers,
      });
      if (result.ok) {
        setMessage("Password changed.");
        setCurrent("");
        setNext("");
        setConfirm("");
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-1">Password</h2>
      <p className="text-xs text-ink-muted mb-4 leading-relaxed">
        Hashed with scrypt and stored only in your own database.
      </p>

      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
      {message && <Notice tone="success" className="mb-3">{message}</Notice>}

      <div className="flex flex-col gap-3 max-w-sm">
        <Field label="Current password" htmlFor="pw-current">
          <Input
            id="pw-current"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field
          label="New password"
          htmlFor="pw-next"
          hint="At least 12 characters."
        >
          <Input
            id="pw-next"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <Field label="Repeat new password" htmlFor="pw-confirm">
          <Input
            id="pw-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        <Toggle
          checked={signOutOthers}
          onChange={setSignOutOthers}
          label="Sign out every other device"
          hint="Recommended — a changed password should end sessions you no longer control."
        />
        <div className="flex justify-end">
          <Button
            variant="primary"
            onClick={submit}
            disabled={pending || !current || !next}
          >
            {pending ? "Changing…" : "Change password"}
          </Button>
        </div>
      </div>
    </section>
  );
}
