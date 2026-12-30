import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { loginAction } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1 className="text-xl font-semibold">Welcome back</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">Sign in to your MoneyFlow AI account.</p>
      {error === "link" && (
        <div className="mb-4">
          <Alert tone="amber">That link is invalid or has expired. Please try again.</Alert>
        </div>
      )}
      <ActionForm action={loginAction} submitLabel="Sign in" pendingLabel="Signing in..." resetOnSuccess={false} className="space-y-4">
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="Email">
          <Input name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
        </Field>
        <Field label="Password">
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        <div className="text-right text-sm">
          <Link href="/forgot-password" className="text-brand-dark hover:underline">Forgot password?</Link>
        </div>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-slate-500">
        New here? <Link href="/register" className="font-medium text-brand-dark hover:underline">Create an account</Link>
      </p>
    </>
  );
}
