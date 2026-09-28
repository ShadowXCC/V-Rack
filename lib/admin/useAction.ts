"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/auth/guard";

/**
 * Runs an admin action and keeps what came back.
 *
 * Every action goes through `adminAction`, which builds a per-field error map on
 * any zod failure and returns it alongside the message. Each editor had grown
 * its own `run()` helper that narrowed the failure to `{ ok: false; error }` and
 * threw the map away — so a validation failure anywhere in the config tool said
 * "Some fields need fixing." and left you to guess which.
 *
 * One helper rather than one per editor, so the next form gets field errors by
 * using it rather than by remembering to.
 */
export interface ActionRunner {
  pending: boolean;
  /** The message for the form-level notice. */
  error: string | null;
  /** Messages for a named field, ready to hand to `<Field error={…}>`. */
  fieldError: (name: string) => string[] | undefined;
  /** Every path with a message, e.g. `specs.cpu.cores` — for flagging a tab. */
  fieldErrorPaths: string[];
  /** True when anything at all went wrong. */
  failed: boolean;
  /**
   * Put a message in the same notice by hand, or clear it.
   *
   * Not every message is a failure: adding a device that found no free unit is
   * worth saying, and the notice is where it belongs.
   */
  setError: (message: string | null) => void;
  run: <T>(
    action: () => Promise<ActionResult<T>>,
    onDone?: (data: T) => void,
  ) => void;
  clear: () => void;
}

export function useAction(): ActionRunner {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Record<string, string[]>
  >({});

  const clear = React.useCallback(() => {
    setError(null);
    setFieldErrors({});
  }, []);

  const run = React.useCallback(
    <T,>(action: () => Promise<ActionResult<T>>, onDone?: (data: T) => void) => {
      clear();
      startTransition(async () => {
        const result = await action();
        if (result.ok) {
          onDone?.(result.data);
          router.refresh();
          return;
        }
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
      });
    },
    [clear, router],
  );

  const fieldError = React.useCallback(
    (name: string) => fieldErrors[name],
    [fieldErrors],
  );

  const fieldErrorPaths = React.useMemo(
    () => Object.keys(fieldErrors),
    [fieldErrors],
  );

  return {
    pending,
    error,
    fieldError,
    fieldErrorPaths,
    failed: error != null,
    setError,
    run,
    clear,
  };
}
