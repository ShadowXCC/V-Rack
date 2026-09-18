"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { loginAction, type AuthState } from "@/lib/actions/auth";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Notice, Panel } from "@/components/ui/Primitives";

const INITIAL: AuthState = {};

export function LoginForm() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(loginAction, INITIAL);

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      router.replace("/admin");
    }
  }, [state.ok, router]);

  return (
    <Panel className="p-5">
      <form action={formAction} className="flex flex-col gap-4">
        {state.error && <Notice tone="danger">{state.error}</Notice>}

        <Field
          label="Username"
          htmlFor="username"
          error={state.fieldErrors?.username}
        >
          <Input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            required
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          error={state.fieldErrors?.password}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>

        {/* Always rendered rather than revealed after a first failed attempt:
            asking only some users for a code would tell an attacker which
            accounts have two-factor turned on. */}
        <Field
          label="Two-factor code"
          htmlFor="token"
          hint="Leave blank if you have not turned this on."
        >
          <Input
            id="token"
            name="token"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="000000"
            mono
          />
        </Field>

        <Button type="submit" variant="primary" size="lg" disabled={pending}>
          {pending ? "Checking…" : "Sign in"}
        </Button>
      </form>
    </Panel>
  );
}
