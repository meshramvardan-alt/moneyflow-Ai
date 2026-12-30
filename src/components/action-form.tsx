"use client";

import * as React from "react";
import { useActionState, useEffect, useRef } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import type { ActionResult } from "@/lib/actions/result";

type Action = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/** A form bound to a server action with pending state, error and success messages. */
export function ActionForm({
  action,
  children,
  submitLabel = "Save",
  pendingLabel = "Saving...",
  className,
  resetOnSuccess = true,
  submitVariant = "primary",
  hideSubmit = false,
}: {
  action: Action;
  children: React.ReactNode;
  submitLabel?: string;
  pendingLabel?: string;
  className?: string;
  resetOnSuccess?: boolean;
  submitVariant?: ButtonProps["variant"];
  hideSubmit?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {state && !state.ok && (
        <div className="mt-4">
          <Alert tone="red">{state.error}</Alert>
        </div>
      )}
      {state?.ok && state.message && (
        <div className="mt-4">
          <Alert tone="green">{state.message}</Alert>
        </div>
      )}
      {!hideSubmit && (
        <div className="mt-5">
          <Button type="submit" variant={submitVariant} disabled={pending}>
            {pending ? pendingLabel : submitLabel}
          </Button>
        </div>
      )}
    </form>
  );
}

/** One-click server action (delete, void, mark read...) with optional confirmation and inline error. */
export function InlineAction({
  action,
  label,
  confirmText,
  variant = "danger",
  size = "sm",
}: {
  action: () => Promise<ActionResult>;
  label: string;
  confirmText?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
}) {
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  return (
    <span className="inline-flex flex-col items-start">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          setError(null);
          startTransition(async () => {
            const res = await action();
            if (!res.ok) setError(res.error);
          });
        }}
      >
        {pending ? "..." : label}
      </Button>
      {error && <span className="mt-1 max-w-[220px] text-xs text-danger">{error}</span>}
    </span>
  );
}
