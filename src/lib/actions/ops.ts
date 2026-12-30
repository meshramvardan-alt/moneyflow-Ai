"use server";

import { revalidatePath } from "next/cache";
import { run } from "@/lib/auth/context";
import { fail, friendlyError, ok, parseForm, type ActionResult } from "./result";
import { toPaise, MoneyError } from "@/lib/money";
import {
  invoiceItemsSchema, invoiceSchema, partySchema, paymentSchema, productSchema, stockAdjustSchema,
} from "@/lib/validators";

type State = ActionResult | null;
type PartyTable = "customers" | "suppliers";

function refresh() {
  revalidatePath("/", "layout");
}

// ---------- invoices (sales and supplier bills) ----------
export async function createInvoiceAction(kind: "sale" | "purchase", _prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    if (ctx.business.type !== "business") return fail("Switch to a business workspace to record sales and bills.");
    const parsed = parseForm(invoiceSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;

    const itemsParsed = invoiceItemsSchema.safeParse(d.items);
    if (!itemsParsed.success) return fail(itemsParsed.error.issues[0]?.message ?? "Check the items");

    const items: Record<string, unknown>[] = [];
    for (const [i, it] of itemsParsed.data.entries()) {
      const n = i + 1;
      const qty = String(it.quantity).trim();
      if (!/^\d+(\.\d{1,3})?$/.test(qty) || Number(qty) <= 0) return fail(`Item ${n}: enter a quantity greater than zero`);
      const row: Record<string, unknown> = { quantity: Number(qty) };
      if (it.product_id) row.product_id = it.product_id;
      if (it.description?.trim()) row.description = it.description.trim();
      if (!it.product_id && !it.description?.trim()) return fail(`Item ${n}: choose a product or type a description`);
      if (it.unit_price !== undefined && it.unit_price.trim() !== "") {
        try {
          row.unit_price_paise = toPaise(it.unit_price);
        } catch (e) {
          return fail(`Item ${n}: ${e instanceof MoneyError ? e.message : "invalid price"}`);
        }
      } else if (!it.product_id) {
        return fail(`Item ${n}: enter a price`);
      }
      if (it.gst_rate !== undefined && String(it.gst_rate).trim() !== "") {
        const g = String(it.gst_rate).trim();
        if (!/^\d{1,3}(\.\d{1,2})?$/.test(g) || Number(g) > 100) return fail(`Item ${n}: GST rate must be between 0 and 100`);
        row.gst_rate = Number(g);
      }
      items.push(row);
    }

    if (kind === "purchase" && !d.party_id) return fail("Choose a supplier.");
    if (d.paid > 0 && !d.account_id) return fail("Choose the account the payment goes through.");

    const { data, error } = await ctx.supabase.rpc("create_invoice", {
      p_kind: kind,
      p_business: ctx.business.id,
      p_party: d.party_id,
      p_issue_date: d.issue_date,
      p_due_date: d.due_date,
      p_items: items,
      p_paid_paise: d.paid,
      p_method: d.payment_method,
      p_account: d.account_id,
      p_notes: d.notes,
    });
    if (error) return fail(friendlyError(error));
    refresh();
    return ok(kind === "sale" ? "Sale recorded." : "Supplier bill recorded.", data as string);
  });
}

export async function recordPaymentAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(paymentSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;
    const { error } = await ctx.supabase.rpc("record_payment", {
      p_invoice: d.invoice_id,
      p_amount: d.amount,
      p_method: d.payment_method,
      p_account: d.account_id,
      p_paid_on: d.paid_on,
      p_note: d.note,
    });
    if (error) return fail(friendlyError(error));
    refresh();
    return ok("Payment recorded.");
  });
}

export async function deletePaymentAction(paymentId: string): Promise<ActionResult> {
  return run(async (ctx) => {
    const { error } = await ctx.supabase.rpc("delete_payment", { p_payment: paymentId });
    if (error) return fail(friendlyError(error));
    refresh();
    return ok();
  });
}

export async function voidInvoiceAction(invoiceId: string): Promise<ActionResult> {
  return run(async (ctx) => {
    const { error } = await ctx.supabase.rpc("void_invoice", { p_invoice: invoiceId });
    if (error) return fail(friendlyError(error));
    refresh();
    return ok();
  });
}

// ---------- customers & suppliers ----------
export async function createPartyAction(table: PartyTable, _prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(partySchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase.from(table).insert({ ...parsed.data, business_id: ctx.business.id });
    if (error) return fail(friendlyError(error));
    refresh();
    return ok(table === "customers" ? "Customer added." : "Supplier added.");
  });
}

export async function updatePartyAction(table: PartyTable, id: string, _prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(partySchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const { error } = await ctx.supabase.from(table).update(parsed.data).eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    refresh();
    return ok("Saved.");
  });
}

export async function deletePartyAction(table: PartyTable, id: string): Promise<ActionResult> {
  return run(async (ctx) => {
    if (!ctx.isOwner) return fail("Only the owner can delete records.");
    const { error } = await ctx.supabase.from(table).delete().eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    refresh();
    return ok();
  });
}

// ---------- products & stock ----------
export async function createProductAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(productSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;
    const { data, error } = await ctx.supabase
      .from("products")
      .insert({
        business_id: ctx.business.id,
        name: d.name,
        sku: d.sku,
        unit: d.unit,
        is_service: d.is_service,
        purchase_price_paise: d.is_service ? 0 : d.purchase_price,
        selling_price_paise: d.selling_price,
        gst_rate: d.gst_rate,
        low_stock_threshold: d.is_service ? 0 : d.low_stock_threshold,
      })
      .select("id")
      .single();
    if (error) return fail(friendlyError(error));
    if (!d.is_service && d.opening_stock > 0) {
      const r = await ctx.supabase.rpc("adjust_stock", { p_product: data.id, p_quantity: d.opening_stock, p_type: "opening", p_note: "Opening stock" });
      if (r.error) return fail(`Product saved, but opening stock failed: ${friendlyError(r.error)}`);
    }
    refresh();
    return ok("Product added.");
  });
}

export async function updateProductAction(id: string, _prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(productSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;
    const { error } = await ctx.supabase
      .from("products")
      .update({
        name: d.name,
        sku: d.sku,
        unit: d.unit,
        purchase_price_paise: d.is_service ? 0 : d.purchase_price,
        selling_price_paise: d.selling_price,
        gst_rate: d.gst_rate,
        low_stock_threshold: d.is_service ? 0 : d.low_stock_threshold,
      })
      .eq("id", id)
      .eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    refresh();
    return ok("Saved.");
  });
}

export async function setProductActiveAction(id: string, active: boolean): Promise<ActionResult> {
  return run(async (ctx) => {
    const { error } = await ctx.supabase.from("products").update({ is_active: active }).eq("id", id).eq("business_id", ctx.business.id);
    if (error) return fail(friendlyError(error));
    refresh();
    return ok();
  });
}

export async function adjustStockAction(_prev: State, formData: FormData): Promise<ActionResult> {
  return run(async (ctx) => {
    const parsed = parseForm(stockAdjustSchema, formData);
    if ("error" in parsed) return fail(parsed.error);
    const d = parsed.data;
    const { error } = await ctx.supabase.rpc("adjust_stock", {
      p_product: d.product_id,
      p_quantity: d.direction === "in" ? d.quantity : -d.quantity,
      p_type: "adjustment",
      p_note: d.note,
    });
    if (error) return fail(friendlyError(error));
    refresh();
    return ok("Stock updated.");
  });
}
