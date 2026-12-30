import "server-only";
import type { AppContext } from "@/lib/auth/context";
import type {
  AccountBalance, Budget, Category, Invoice, InvoiceItem, Party, Product, Recurring, SavingsGoal, Txn,
} from "@/lib/types";

/**
 * Read helpers. All queries run with the signed-in user's session, so Row Level Security
 * guarantees they can only ever see rows of businesses they belong to. We still filter by the
 * selected business_id explicitly.
 */

const num = <T extends object>(row: T, keys: (keyof T & string)[]): T => {
  // PostgREST returns bigint/numeric as numbers, but be defensive in case a string slips through.
  const out = { ...row } as Record<string, unknown>;
  for (const k of keys) if (out[k] !== null && out[k] !== undefined) out[k] = Number(out[k]);
  return out as T;
};

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? ([] as unknown)) as T;
}

export async function getAccounts(ctx: AppContext): Promise<AccountBalance[]> {
  const rows = check(
    await ctx.supabase
      .from("account_balances")
      .select("account_id, name, type, is_archived, balance_paise")
      .eq("business_id", ctx.business.id)
      .order("name"),
  ) as AccountBalance[];
  return rows.map((r) => num(r, ["balance_paise"]));
}

export async function getCategories(ctx: AppContext): Promise<Category[]> {
  return check(
    await ctx.supabase.from("categories").select("id, name, kind, is_inventory").eq("business_id", ctx.business.id).order("name"),
  ) as Category[];
}

const TXN_COLS =
  "id, account_id, to_account_id, category_id, type, amount_paise, payment_method, occurred_on, description, notes, customer_id, supplier_id, invoice_id, payment_record_id, created_at";

export interface TxnFilters {
  from?: string;
  to?: string;
  type?: string;
  categoryId?: string;
  accountId?: string;
  method?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export async function getTransactions(ctx: AppContext, f: TxnFilters = {}): Promise<{ rows: Txn[]; total: number }> {
  let q = ctx.supabase
    .from("transactions")
    .select(TXN_COLS, { count: "exact" })
    .eq("business_id", ctx.business.id)
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (f.from) q = q.gte("occurred_on", f.from);
  if (f.to) q = q.lte("occurred_on", f.to);
  if (f.type) q = q.eq("type", f.type);
  if (f.categoryId) q = q.eq("category_id", f.categoryId);
  if (f.accountId) q = q.or(`account_id.eq.${f.accountId},to_account_id.eq.${f.accountId}`);
  if (f.method) q = q.eq("payment_method", f.method);
  if (f.q) {
    // strip characters that have meaning in PostgREST filter syntax / LIKE wildcards
    const term = f.q.replace(/[,()%*_\\]/g, " ").trim().slice(0, 60);
    if (term) q = q.or(`description.ilike.%${term}%,notes.ilike.%${term}%`);
  }
  const limit = Math.min(f.limit ?? 50, 1000);
  const offset = f.offset ?? 0;
  const res = await q.range(offset, offset + limit - 1);
  if (res.error) throw new Error(res.error.message);
  return { rows: (res.data as unknown as Txn[]).map((r) => num(r, ["amount_paise"])), total: res.count ?? 0 };
}

/** All transactions from a date onwards, for analytics (capped at 5000 rows). */
export async function getTransactionsSince(ctx: AppContext, from: string, to?: string): Promise<Txn[]> {
  let q = ctx.supabase.from("transactions").select(TXN_COLS).eq("business_id", ctx.business.id).gte("occurred_on", from);
  if (to) q = q.lte("occurred_on", to);
  const res = await q.order("occurred_on", { ascending: false }).limit(5000);
  return (check(res) as unknown as Txn[]).map((r) => num(r, ["amount_paise"]));
}

const INV_COLS = "id, kind, number, customer_id, supplier_id, issue_date, due_date, status, subtotal_paise, gst_paise, total_paise, paid_paise, notes";

export async function getInvoices(ctx: AppContext, opts: { kind?: "sale" | "purchase"; limit?: number } = {}): Promise<Invoice[]> {
  let q = ctx.supabase.from("invoices").select(INV_COLS).eq("business_id", ctx.business.id);
  if (opts.kind) q = q.eq("kind", opts.kind);
  const res = await q.order("issue_date", { ascending: false }).order("created_at", { ascending: false }).limit(opts.limit ?? 2000);
  return (check(res) as unknown as Invoice[]).map((r) => num(r, ["subtotal_paise", "gst_paise", "total_paise", "paid_paise"]));
}

export async function getInvoiceItems(ctx: AppContext, invoiceIds?: string[]): Promise<InvoiceItem[]> {
  let q = ctx.supabase
    .from("invoice_items")
    .select("id, invoice_id, product_id, description, quantity, unit_price_paise, unit_cost_paise, gst_rate, line_subtotal_paise, line_gst_paise")
    .eq("business_id", ctx.business.id);
  if (invoiceIds) {
    if (invoiceIds.length === 0) return [];
    q = q.in("invoice_id", invoiceIds);
  }
  const res = await q.limit(10000);
  return (check(res) as unknown as InvoiceItem[]).map((r) =>
    num(r, ["quantity", "unit_price_paise", "unit_cost_paise", "gst_rate", "line_subtotal_paise", "line_gst_paise"]),
  );
}

export async function getParties(ctx: AppContext, table: "customers" | "suppliers"): Promise<Party[]> {
  return check(
    await ctx.supabase
      .from(table)
      .select("id, name, phone, email, address, gstin, notes")
      .eq("business_id", ctx.business.id)
      .order("name"),
  ) as Party[];
}

export async function getProducts(ctx: AppContext): Promise<Product[]> {
  const rows = check(
    await ctx.supabase
      .from("products")
      .select("id, name, sku, unit, is_service, purchase_price_paise, selling_price_paise, gst_rate, stock_qty, low_stock_threshold, is_active")
      .eq("business_id", ctx.business.id)
      .order("name"),
  ) as Product[];
  return rows.map((r) => num(r, ["purchase_price_paise", "selling_price_paise", "gst_rate", "stock_qty", "low_stock_threshold"]));
}

export async function getBudgets(ctx: AppContext, month?: string): Promise<Budget[]> {
  let q = ctx.supabase.from("budgets").select("id, category_id, month, limit_paise, alert_pct").eq("business_id", ctx.business.id);
  if (month) q = q.eq("month", month);
  return (check(await q) as Budget[]).map((r) => num(r, ["limit_paise", "alert_pct"]));
}

export async function getGoals(ctx: AppContext): Promise<SavingsGoal[]> {
  const rows = check(
    await ctx.supabase
      .from("savings_goals")
      .select("id, name, target_paise, saved_paise, target_date, is_completed")
      .eq("business_id", ctx.business.id)
      .order("created_at"),
  ) as SavingsGoal[];
  return rows.map((r) => num(r, ["target_paise", "saved_paise"]));
}

export async function getRecurring(ctx: AppContext): Promise<Recurring[]> {
  const rows = check(
    await ctx.supabase
      .from("recurring_transactions")
      .select("id, account_id, category_id, type, amount_paise, payment_method, description, frequency, next_run_on, end_on, is_subscription, is_active")
      .eq("business_id", ctx.business.id)
      .order("next_run_on"),
  ) as Recurring[];
  return rows.map((r) => num(r, ["amount_paise"]));
}

export interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  is_read: boolean;
  created_at: string;
}

export async function getNotifications(ctx: AppContext, limit = 50): Promise<NotificationRow[]> {
  return check(
    await ctx.supabase
      .from("notifications")
      .select("id, kind, title, body, is_read, created_at")
      .eq("business_id", ctx.business.id)
      .order("created_at", { ascending: false })
      .limit(limit),
  ) as NotificationRow[];
}

export const nameMap = <T extends { id: string; name: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r.name]));
