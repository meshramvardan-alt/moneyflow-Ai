"use server";

import { revalidatePath } from "next/cache";
import { run } from "@/lib/auth/context";
import { friendlyError, ok, fail, type ActionResult } from "./result";

export async function markReadAction(id: string): Promise<ActionResult> {
  return run(async (ctx) => {
    const { error } = await ctx.supabase.from("notifications").update({ is_read: true }).eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok();
  });
}

export async function markAllReadAction(): Promise<ActionResult> {
  return run(async (ctx) => {
    const { error } = await ctx.supabase.from("notifications").update({ is_read: true }).eq("business_id", ctx.business.id).eq("is_read", false);
    if (error) return fail(friendlyError(error));
    revalidatePath("/", "layout");
    return ok();
  });
}
