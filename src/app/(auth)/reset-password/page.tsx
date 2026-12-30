import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Field, Input } from "@/components/ui/form";
import { resetPasswordAction } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">You opened a secure reset link. Set a new password to continue.</p>
      <ActionForm action={resetPasswordAction} submitLabel="Update password" pendingLabel="Updating..." resetOnSuccess={false} className="space-y-4">
        <Field label="New password" hint="At least 8 characters.">
          <Input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
        </Field>
        <Field label="Confirm password">
          <Input name="confirm" type="password" autoComplete="new-password" required />
        </Field>
      </ActionForm>
    </>
  );
}
