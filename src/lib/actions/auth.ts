"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { fail, friendlyError, ok, parseForm, type ActionResult } from "./result";
import { forgotSchema, loginSchema, profileSchema, registerSchema, resetSchema } from "@/lib/validators";
import { run } from "@/lib/auth/context";
import { siteUrl } from "@/lib/env";

type State = ActionResult | null;

/** Only allow same-site relative redirects after login. */
function safeNext(next: string | undefined): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) return next;
  return "/dashboard";
}

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : siteUrl();
}

export async function registerAction(_prev: State, formData: FormData): Promise<ActionResult> {
  const parsed = parseForm(registerSchema, formData);
  if ("error" in parsed) return fail(parsed.error);
  const { full_name, email, password } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name }, emailRedirectTo: `${await origin()}/auth/callback?next=/dashboard` },
  });
  if (error) return fail(friendlyError(error));
  if (!data.session) {
    return ok("Account created. Check your email and click the confirmation link to sign in.");
  }
  redirect("/dashboard");
}

export async function loginAction(_prev: State, formData: FormData): Promise<ActionResult> {
  const parsed = parseForm(loginSchema, formData);
  if ("error" in parsed) return fail(parsed.error);
  const { email, password, next } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return fail("Incorrect email or password.");
  redirect(safeNext(next));
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function forgotPasswordAction(_prev: State, formData: FormData): Promise<ActionResult> {
  const parsed = parseForm(forgotSchema, formData);
  if ("error" in parsed) return fail(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await origin()}/auth/callback?next=/reset-password`,
  });
  if (error) return fail(friendlyError(error));
  // Same message whether or not the email exists (prevents account enumeration)
  return ok("If that email has an account, a reset link is on its way.");
}

export async function resetPasswordAction(_prev: State, formData: FormData): Promise<ActionResult> {
  const parsed = parseForm(resetSchema, formData);
  if ("error" in parsed) return fail(parsed.error);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("This reset link has expired. Request a new one.");
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(friendlyError(error));
  redirect("/dashboard");
}

export async function updateProfileAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(profileSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase
      .from("profiles")
      .update({ full_name: parsed.data.full_name, phone: parsed.data.phone })
      .eq("id", ctx.user.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok("Profile saved.");
  });
}

export async function changePasswordAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(resetSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return fail(friendlyError(error));
    return ok("Password updated.");
  });
}
