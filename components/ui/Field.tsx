"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Form primitives.
 *
 * Every control is a real HTML element with a real label association, because
 * the config tool is a lot of forms and the fastest way to make that pleasant
 * is for tab, type and enter to work the way the browser already does.
 */

const CONTROL =
  "w-full bg-surface-2 border border-hairline rounded-md px-2.5 py-1.5 text-sm text-ink " +
  "placeholder:text-ink-muted transition-colors " +
  "hover:border-hairline-strong focus:border-accent focus:outline-none " +
  "focus:ring-2 focus:ring-accent/25 disabled:opacity-50";

export interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | string[];
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  className,
  children,
}: FieldProps) {
  const errors = Array.isArray(error) ? error : error ? [error] : [];

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="text-xs font-medium text-ink-secondary flex items-center gap-1"
      >
        {label}
        {required && (
          <span className="text-danger" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !errors.length && (
        <p className="text-xs text-ink-muted leading-relaxed">{hint}</p>
      )}
      {errors.map((message) => (
        <p key={message} className="text-xs text-danger leading-relaxed">
          {message}
        </p>
      ))}
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { mono?: boolean }
>(function Input({ className, mono, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(CONTROL, mono && "font-mono tabular-nums", className)}
      {...props}
    />
  );
});

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { mono?: boolean }
>(function Textarea({ className, mono, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(CONTROL, "resize-y min-h-20", mono && "font-mono", className)}
      {...props}
    />
  );
});

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={cn(CONTROL, "pr-8", className)} {...props}>
      {children}
    </select>
  );
});

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  id?: string;
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
  id,
}: ToggleProps) {
  const generated = React.useId();
  const inputId = id ?? generated;

  return (
    <div className="flex items-start gap-3">
      <button
        type="button"
        role="switch"
        id={inputId}
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "mt-0.5 relative h-5 w-9 shrink-0 rounded-full border transition-colors",
          "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2",
          checked
            ? "bg-accent border-accent"
            : "bg-surface-3 border-hairline-strong",
          disabled && "opacity-50 pointer-events-none",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0 h-3.5 w-3.5 rounded-full bg-surface-0 transition-transform",
            checked ? "translate-x-4.5" : "translate-x-0.5",
          )}
        />
      </button>
      <div className="min-w-0">
        <label
          htmlFor={inputId}
          className="text-sm text-ink cursor-pointer select-none"
        >
          {label}
        </label>
        {hint && (
          <p className="text-xs text-ink-muted leading-relaxed mt-0.5">{hint}</p>
        )}
      </div>
    </div>
  );
}

/** Fieldset with a heading, used to group spec sections in the device form. */
export function FieldGroup({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <fieldset className={cn("min-w-0", className)}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <legend className="text-sm font-medium text-ink">{title}</legend>
          {description && (
            <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
              {description}
            </p>
          )}
        </div>
        {actions}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </fieldset>
  );
}
