"use server";

import { revalidatePath } from "next/cache";
import { run } from "@/lib/auth/context";
import { fail, friendlyError, ok, parseForm, type ActionResult } from "./result";
import { budgetSchema, goalDepositSchema, goalSchema, recurringSchema } from "@/lib/validators";

type State = ActionResult | null;

export async function saveBudgetAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(budgetSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;
    const { error } = await ctx.supabase.from("budgets").upsert(
      { business_id: ctx.business.id, category_id: d.category_id, month: d.month, limit_paise: d.limit, alert_pct: d.alert_pct },
      { onConflict: "business_id,category_id,month" },
    );
    if (error) return fail(friendlyError(error));
    revalidatePath("/personal");
    return ok("Budget saved.");
  });
}

export async function deleteBudgetAction(id: string): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can delete budgets.");
    const { error } = await ctx.supabase.from("budgets").delete().eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/personal");
    return ok();
  });
}

export async function createGoalAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(goalSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;
    const { error } = await ctx.supabase.from("savings_goals").insert({
      business_id: ctx.business.id,
      name: d.name,
      target_paise: d.target,
      saved_paise: d.saved,
      target_date: d.target_date,
      is_completed: d.saved >= d.target,
    });
    if (error) return fail(friendlyError(error));
    revalidatePath("/personal");
    return ok("Goal created.");
  });
}

export async function depositGoalAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(goalDepositSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase.rpc("add_to_goal", { p_goal: parsed.data.goal_id, p_amount: parsed.data.amount });
    if (error) return fail(friendlyError(error));
    revalidatePath("/personal");
    return ok("Added to your goal.");
  });
}

export async function deleteGoalAction(id: string): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can delete goals.");
    const { error } = await ctx.supabase.from("savings_goals").delete().eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/personal");
    return ok();
  });
}

export async function createRecurringAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(recurringSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;
    const { error } = await ctx.supabase.from("recurring_transactions").insert({
      business_id: ctx.business.id,
      account_id: d.account_id,
      category_id: d.category_id,
      type: d.type,
      amount_paise: d.amount,
      payment_method: d.payment_method,
      description: d.description,
      frequency: d.frequency,
      next_run_on: d.next_run_on,
      end_on: d.end_on,
      is_subscription: d.is_subscription,
    });
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok("Saved. It will be added to your transactions on the due date.");
  });
}

export async function toggleRecurringAction(id: string, active: boolean): Promise<ActionResult> {
  return run(async (ctx) => {
    const { error } = await ctx.supabase.from("recurring_transactions").update({ is_active: active }).eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/personal");
    return ok();
  });
}

export async function deleteRecurringAction(id: string): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can delete recurring items.");
    const { error } = await ctx.supabase.from("recurring_transactions").delete().eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/personal");
    return ok();
  });
}
