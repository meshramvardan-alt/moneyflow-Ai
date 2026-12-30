import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Field, Input } from "@/components/ui/form";
import { registerAction } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Create your account</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">Free to start. You get a personal workspace right away and can add a business after.</p>
      <ActionForm action={registerAction} submitLabel="Create account" pendingLabel="Creating..." className="space-y-4">
        <Field label="Full name">
          <Input name="full_name" autoComplete="name" required maxLength={100} placeholder="Your name" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <Input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
        </Field>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account? <Link href="/login" className="font-medium text-brand-dark hover:underline">Sign in</Link>
      </p>
    </>
  );
}
