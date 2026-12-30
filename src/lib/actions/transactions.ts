"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { run } from "@/lib/auth/context";
import { fail, friendlyError, ok, parseForm, type ActionResult } from "./result";
import { transactionSchema } from "@/lib/validators";

type State = ActionResult | null;

function toRow(d: ReturnType<typeof transactionSchema.parse>) {
  return {
    type: d.type,
    amount_paise: d.amount,
    account_id: d.account_id,
    to_account_id: d.to_account_id,
    category_id: d.category_id,
    payment_method: d.payment_method,
    occurred_on: d.occurred_on,
    description: d.description,
    notes: d.notes,
  };
}

export async function createTransactionAction(_prev: State, formData: FormData): Promise<ActionResult> {
  const stay = formData.get("stay") === "1";
  const res = await run(async (ctx) => {
    const parsed = parseForm(transactionSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase
      .from("transactions")
      .insert({ ...toRow(parsed.data), business_id: ctx.business.id, created_by: ctx.user.id });
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok("Transaction saved.");
  });
  if (res.ok && !stay) redirect("/transactions");
  return res;
}

export async function updateTransactionAction(id: string, _prev: State, formData: FormData): Promise<ActionResult> {
  const res = await run(async (ctx) => {
    const parsed = parseForm(transactionSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { data, error } = await ctx.supabase
      .from("transactions")
      .update(toRow(parsed.data))
      .eq("id", id)
      .eq("business_id", ctx.business.id)
      .select("id");
    if (error) return fail(friendlyError(error));
    if (!data || data.length === 0) {
      return fail("This transaction cannot be edited (it may belong to an invoice payment).");
    }
    revalidatePath("/", "layout");
    return ok("Saved.");
  });
  if (res.ok) redirect("/transactions");
  return res;
}

export async function deleteTransactionAction(id: string): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the business owner can delete transactions.");
    const { data, error } = await ctx.supabase
      .from("transactions")
      .delete()
      .eq("id", id)
      .eq("business_id", ctx.business.id)
      .select("id");
    if (error) return fail(friendlyError(error));
    if (!data || data.length === 0) {
      return fail("This entry belongs to an invoice payment. Delete the payment from the invoice instead.");
    }
    revalidatePath("/", "layout");
    return ok();
  });
}
