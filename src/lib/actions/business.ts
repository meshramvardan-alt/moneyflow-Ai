"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { BUSINESS_COOKIE, requireContext, run } from "@/lib/auth/context";
import { fail, friendlyError, ok, parseForm, type ActionResult } from "./result";
import { accountSchema, businessSchema, categorySchema, memberSchema } from "@/lib/validators";

type State = ActionResult | null;

export async function switchBusinessAction(formData: FormData) {
  const id = String(formData.get("business_id") ?? "");
  const ctx = await requireContext();
  // Only businesses the user is actually a member of (RLS-filtered list) can be selected
  if (ctx.memberships.some((m) => m.business.id === id)) {
    (await cookies()).set(BUSINESS_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function createBusinessAction(_prev: State, formData: FormData): Promise<ActionResult> {
  const parsed = parseForm(businessSchema, formData);
  if ("error" in parsed) return fail(parsed.error);
  let newId: string;
  const res = await run(async (ctx) => {
    const { data, error } = await ctx.supabase.rpc("create_business", {
      p_name: parsed.data.name,
      p_gstin: parsed.data.gstin,
      p_address: parsed.data.address,
    });
    if (error) return fail(friendlyError(error));
    newId = data as string;
    return ok("Business created.", newId);
  });
  if (res.ok && res.id) {
    (await cookies()).set(BUSINESS_COOKIE, res.id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
    revalidatePath("/", "layout");
    redirect("/business");
  }
  return res;
}

export async function updateBusinessAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can change business details.");
    const parsed = parseForm(businessSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase
      .from("businesses")
      .update({ name: parsed.data.name, gstin: parsed.data.gstin, address: parsed.data.address })
      .eq("id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok("Saved.");
  });
}

export async function addMemberAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can add team members.");
    const parsed = parseForm(memberSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase.rpc("add_member_by_email", {
      p_business: ctx.business.id,
      p_email: parsed.data.email,
      p_role: parsed.data.role,
    });
    if (error) return fail(friendlyError(error));
    revalidatePath("/settings");
    return ok("Team member added.");
  });
}

export async function removeMemberAction(memberId: string): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can remove team members.");
    const { error } = await ctx.supabase.from("business_members").delete().eq("id", memberId).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/settings");
    return ok();
  });
}

export async function createAccountAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(accountSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase.from("accounts").insert({
      business_id: ctx.business.id,
      name: parsed.data.name,
      type: parsed.data.type,
      opening_balance_paise: parsed.data.opening_balance,
    });
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok("Account added.");
  });
}

export async function archiveAccountAction(accountId: string, archive: boolean): Promise<ActionResult> {
  return run(async (ctx) => {
    const { error } = await ctx.supabase.from("accounts").update({ is_archived: archive }).eq("id", accountId).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok();
  });
}

export async function createCategoryAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(categorySchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase.from("categories").insert({
      business_id: ctx.business.id,
      name: parsed.data.name,
      kind: parsed.data.kind,
    });
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok("Category added.");
  });
}

export async function deleteCategoryAction(categoryId: string): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can delete categories.");
    const { error } = await ctx.supabase.from("categories").delete().eq("id", categoryId).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok();
  });
}
