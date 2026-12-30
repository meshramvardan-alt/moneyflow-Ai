import "server-only";
import type { AppContext } from "@/lib/auth/context";
import { getBudgets, getCategories, getInvoices, getProducts, getRecurring, getTransactionsSince } from "@/lib/data";
import { addDays, addMonths, endOfMonth, formatDate, startOfMonth, todayISO } from "@/lib/dates";
import { budgetStatuses, lowStock, overdue, summarize, unusualSpending } from "@/lib/finance";
import { formatINR } from "@/lib/money";

interface Draft {
  kind: string;
  title: string;
  body: string;
  dedupe_key: string;
}

/**
 * Builds notifications from the current data. Each one has a dedupe_key and the table has a
 * unique (business_id, dedupe_key) constraint, so running this repeatedly never creates duplicates.
 */
export async function generateNotifications(ctx: AppContext): Promise<number> {
  const today = todayISO();
  const month = startOfMonth(today);
  const drafts: Draft[] = [];

  // Runs the due recurring transactions first so budgets include them.
  await ctx.supabase.rpc("run_due_recurring", { p_business: ctx.business.id });

  const since = addMonths(month, -4);
  const [categories, budgets, txns, recurring] = await Promise.all([
    getCategories(ctx),
    getBudgets(ctx, month),
    getTransactionsSince(ctx, since),
    getRecurring(ctx),
  ]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));

  // Budgets
  for (const s of budgetStatuses(budgets, txns, month)) {
    if (s.state === "ok") continue;
    const name = catName.get(s.budget.category_id) ?? "A category";
    drafts.push({
      kind: s.state === "exceeded" ? "budget_exceeded" : "budget_warning",
      title: s.state === "exceeded" ? `${name} budget exceeded` : `${name} budget almost used`,
      body: `You have spent ${formatINR(s.spent)} of your ${formatINR(s.budget.limit_paise)} budget (${s.pct}%).`,
      dedupe_key: `budget:${s.budget.id}:${month}:${s.state}`,
    });
  }

  // Unusual spending
  for (const u of unusualSpending(txns, categories, today)) {
    drafts.push({
      kind: "unusual_spending",
      title: `Unusual spending on ${u.name}`,
      body: `${formatINR(u.current)} this month versus an average of ${formatINR(u.average)}.`,
      dedupe_key: `unusual:${u.category_id}:${month}`,
    });
  }

  // Upcoming recurring (next 3 days)
  const soon = addDays(today, 3);
  for (const r of recurring) {
    if (r.is_active && r.next_run_on > today && r.next_run_on <= soon) {
      drafts.push({
        kind: "recurring_upcoming",
        title: `Upcoming: ${r.description}`,
        body: `${formatINR(r.amount_paise)} is due on ${formatDate(r.next_run_on)}.`,
        dedupe_key: `recurring:${r.id}:${r.next_run_on}`,
      });
    }
  }

  // Previous month summary (once)
  const prev = addMonths(month, -1);
  const prevTxns = txns.filter((t) => t.occurred_on >= prev && t.occurred_on <= endOfMonth(prev));
  if (prevTxns.length > 0) {
    const s = summarize(prevTxns);
    drafts.push({
      kind: "monthly_summary",
      title: `Your ${formatDate(prev).slice(3)} summary`,
      body: `Income ${formatINR(s.income)}, expenses ${formatINR(s.expense)}, ${s.net >= 0 ? "saved" : "overspent by"} ${formatINR(Math.abs(s.net))}.`,
      dedupe_key: `summary:${prev}`,
    });
  }

  if (ctx.business.type === "business") {
    const [products, invoices] = await Promise.all([getProducts(ctx), getInvoices(ctx)]);
    for (const p of lowStock(products)) {
      drafts.push({
        kind: "low_stock",
        title: `Low stock: ${p.name}`,
        body: `Only ${p.stock_qty} ${p.unit} left (alert level ${p.low_stock_threshold}).`,
        dedupe_key: `lowstock:${p.id}:${p.stock_qty}`,
      });
    }
    for (const i of overdue(invoices.filter((x) => x.kind === "sale"), today)) {
      drafts.push({
        kind: "payment_pending",
        title: `Payment overdue: ${i.number}`,
        body: `${formatINR(i.total_paise - i.paid_paise)} was due on ${formatDate(i.due_date!)}.`,
        dedupe_key: `overdue:${i.id}`,
      });
    }
  }

  if (drafts.length === 0) return 0;
  const { error } = await ctx.supabase.from("notifications").upsert(
    drafts.map((d) => ({ ...d, business_id: ctx.business.id, user_id: null })),
    { onConflict: "business_id,dedupe_key", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
  return drafts.length;
}
