"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setupAction, type AuthState } from "@/lib/actions/auth";
import { Button } from "@/components/ui/Button";
import { Field, Input, Toggle } from "@/components/ui/Field";
import { Notice, Panel } from "@/components/ui/Primitives";

const INITIAL: AuthState = {};

export function SetupForm() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(setupAction, INITIAL);
  const [seedDemo, setSeedDemo] = useState(true);

  useEffect(() => {
    if (state.ok) {
      // A full refresh rather than a push: the session cookie was just set and
      // every layout above needs to see it.
      router.refresh();
      router.replace("/admin");
    }
  }, [state.ok, router]);

  return (
    <Panel className="p-5">
      <form action={formAction} className="flex flex-col gap-4">
        {state.error && <Notice tone="danger">{state.error}</Notice>}

        <Field
          label="Site name"
          htmlFor="siteTitle"
          hint="Shown in the header and the browser tab."
          error={state.fieldErrors?.siteTitle}
          required
        >
          <Input
            id="siteTitle"
            name="siteTitle"
            defaultValue="My Homelab"
            autoComplete="off"
            required
          />
        </Field>

        <Field
          label="Your name"
          htmlFor="ownerName"
          hint="Optional. Appears in the footer as the owner of the lab."
          error={state.fieldErrors?.ownerName}
        >
          <Input id="ownerName" name="ownerName" autoComplete="name" />
        </Field>

        <hr className="border-hairline" />

        <Field
          label="Username"
          htmlFor="username"
          error={state.fieldErrors?.username}
          required
        >
          <Input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          hint="At least 12 characters. A passphrase is easier to remember and harder to guess."
          error={state.fieldErrors?.password}
          required
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
          />
        </Field>

        <Field
          label="Repeat password"
          htmlFor="confirm"
          error={state.fieldErrors?.confirm}
          required
        >
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
          />
        </Field>

        <hr className="border-hairline" />

        <Toggle
          checked={seedDemo}
          onChange={setSeedDemo}
          label="Start with a demo lab"
          hint="Fills the app with an example homelab so you can see how everything works. You can wipe it in one click later."
        />
        <input type="hidden" name="seedDemo" value={seedDemo ? "on" : "off"} />

        <Button type="submit" variant="primary" size="lg" disabled={pending}>
          {pending ? "Setting up…" : "Create account and finish"}
        </Button>

        <p className="text-[11px] text-ink-muted leading-relaxed">
          You can turn on two-factor authentication straight afterwards from
          Security. Worth doing if this instance will be reachable from outside
          your network.
        </p>
      </form>
    </Panel>
  );
}
