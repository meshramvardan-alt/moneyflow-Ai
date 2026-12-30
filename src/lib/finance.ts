/**
 * Pure financial calculations (no I/O) so every number shown in the app and given to the
 * AI assistant comes from tested code. All amounts are integer paise.
 */
import { addMonths, lastMonths, startOfMonth, endOfMonth } from "./dates";
import { sumPaise, percentOf } from "./money";
import type {
  Budget, Category, Invoice, InvoiceItem, Product, SavingsGoal, Txn,
} from "./types";

// ---------- income / expense ----------
export interface Summary {
  income: number;
  expense: number; // expenses net of refunds
  refunds: number;
  net: number; // income - expense
}

export function summarize(txns: Pick<Txn, "type" | "amount_paise">[]): Summary {
  let income = 0;
  let expenseGross = 0;
  let refunds = 0;
  for (const t of txns) {
    if (t.type === "income") income += t.amount_paise;
    else if (t.type === "expense") expenseGross += t.amount_paise;
    else if (t.type === "refund") refunds += t.amount_paise;
    // transfers move money between own accounts: neither income nor expense
  }
  const expense = expenseGross - refunds;
  return { income, expense, refunds, net: income - expense };
}

export interface CategoryTotal {
  category_id: string | null;
  name: string;
  total: number;
}

/** Net spend per expense category (refunds reduce the category total), sorted high to low. */
export function expenseByCategory(
  txns: Pick<Txn, "type" | "amount_paise" | "category_id">[],
  categories: Pick<Category, "id" | "name">[],
): CategoryTotal[] {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const totals = new Map<string | null, number>();
  for (const t of txns) {
    if (t.type !== "expense" && t.type !== "refund") continue;
    const delta = t.type === "expense" ? t.amount_paise : -t.amount_paise;
    totals.set(t.category_id, (totals.get(t.category_id) ?? 0) + delta);
  }
  return [...totals.entries()]
    .map(([category_id, total]) => ({
      category_id,
      name: category_id ? (names.get(category_id) ?? "Unknown") : "Uncategorised",
      total,
    }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
}

export interface MonthPoint {
  month: string; // YYYY-MM-01
  income: number;
  expense: number;
  net: number;
}

/** Income/expense per calendar month for the last n months (zero-filled). */
export function monthlySeries(
  txns: Pick<Txn, "type" | "amount_paise" | "occurred_on">[],
  n: number,
  today?: string,
): MonthPoint[] {
  const months = lastMonths(n, today);
  const byMonth = new Map(months.map((m) => [m, { income: 0, expense: 0, refunds: 0 }]));
  for (const t of txns) {
    const bucket = byMonth.get(startOfMonth(t.occurred_on));
    if (!bucket) continue;
    if (t.type === "income") bucket.income += t.amount_paise;
    else if (t.type === "expense") bucket.expense += t.amount_paise;
    else if (t.type === "refund") bucket.refunds += t.amount_paise;
  }
  return months.map((m) => {
    const b = byMonth.get(m)!;
    const expense = b.expense - b.refunds;
    return { month: m, income: b.income, expense, net: b.income - expense };
  });
}

/** Running cumulative cash flow per month. */
export function cumulativeCashFlow(points: MonthPoint[], opening = 0) {
  let run = opening;
  return points.map((p) => {
    run += p.net;
    return { month: p.month, net: p.net, balance: run };
  });
}

// ---------- budgets ----------
export type BudgetState = "ok" | "warning" | "exceeded";

export interface BudgetStatus {
  budget: Budget;
  spent: number;
  remaining: number;
  pct: number;
  state: BudgetState;
}

export function budgetState(spent: number, limit: number, alertPct: number): BudgetState {
  if (spent > limit) return "exceeded";
  if (limit > 0 && spent * 100 >= limit * alertPct) return "warning";
  return "ok";
}

export function budgetStatuses(
  budgets: Budget[],
  txns: Pick<Txn, "type" | "amount_paise" | "category_id" | "occurred_on">[],
  month: string,
): BudgetStatus[] {
  const from = startOfMonth(month);
  const to = endOfMonth(month);
  const inMonth = txns.filter((t) => t.occurred_on >= from && t.occurred_on <= to);
  return budgets
    .filter((b) => b.month === from)
    .map((b) => {
      const spent = Math.max(
        0,
        sumPaise(inMonth.filter((t) => t.category_id === b.category_id && t.type === "expense").map((t) => t.amount_paise)) -
          sumPaise(inMonth.filter((t) => t.category_id === b.category_id && t.type === "refund").map((t) => t.amount_paise)),
      );
      return {
        budget: b,
        spent,
        remaining: b.limit_paise - spent,
        pct: percentOf(spent, b.limit_paise),
        state: budgetState(spent, b.limit_paise, b.alert_pct),
      };
    });
}

// ---------- savings ----------
export function goalProgress(g: Pick<SavingsGoal, "target_paise" | "saved_paise">) {
  const pct = Math.min(100, percentOf(g.saved_paise, g.target_paise));
  return { pct, remaining: Math.max(0, g.target_paise - g.saved_paise), done: g.saved_paise >= g.target_paise };
}

/** Monthly savings needed to hit a goal by its date (rounded up to whole paise). */
export function monthlyNeeded(remaining: number, targetDate: string | null, today: string): number | null {
  if (!targetDate || remaining <= 0) return null;
  const [ty, tm] = targetDate.split("-").map(Number);
  const [y, m] = today.split("-").map(Number);
  const months = Math.max(1, (ty - y) * 12 + (tm - m));
  return Math.ceil(remaining / months);
}

/**
 * Simple, transparent forecast: average net savings of the last `window` COMPLETE months
 * (excluding the current partial month). Returns null when there is no history.
 */
export function forecastNextMonthSavings(points: MonthPoint[], window = 3): number | null {
  const complete = points.slice(0, -1).filter((p) => p.income > 0 || p.expense > 0);
  const recent = complete.slice(-window);
  if (recent.length === 0) return null;
  return Math.round(sumPaise(recent.map((p) => p.net)) / recent.length);
}

/** Monthly cost of a recurring item (integer paise, rounded). */
export function monthlyEquivalent(amount: number, frequency: "daily" | "weekly" | "monthly" | "yearly"): number {
  switch (frequency) {
    case "daily": return amount * 30;
    case "weekly": return Math.round((amount * 52) / 12);
    case "monthly": return amount;
    case "yearly": return Math.round(amount / 12);
  }
}

export interface CategoryChange {
  name: string;
  current: number;
  previous: number;
  change: number; // current - previous
}

/** Spend per category this month vs last month (union of both), biggest increase first. */
export function categoryComparison(
  txns: Pick<Txn, "type" | "amount_paise" | "category_id" | "occurred_on">[],
  categories: Pick<Category, "id" | "name">[],
  month: string,
): CategoryChange[] {
  const cur = startOfMonth(month);
  const prev = addMonths(cur, -1);
  const a = new Map(expenseByCategory(txns.filter((t) => startOfMonth(t.occurred_on) === cur), categories).map((c) => [c.name, c.total]));
  const b = new Map(expenseByCategory(txns.filter((t) => startOfMonth(t.occurred_on) === prev), categories).map((c) => [c.name, c.total]));
  const names = new Set([...a.keys(), ...b.keys()]);
  return [...names]
    .map((name) => {
      const current = a.get(name) ?? 0;
      const previous = b.get(name) ?? 0;
      return { name, current, previous, change: current - previous };
    })
    .sort((x, y) => y.change - x.change);
}

export type HealthLevel = "healthy" | "fair" | "attention";

/** Simple, explainable rule: savings rate >= 20% healthy, 5-19% fair, otherwise needs attention. */
export function financialHealth(income: number, expense: number): { savingsRatePct: number | null; level: HealthLevel } {
  if (income <= 0) return { savingsRatePct: null, level: expense > 0 ? "attention" : "fair" };
  const rate = Math.floor(((income - expense) * 100) / income);
  return { savingsRatePct: rate, level: rate >= 20 ? "healthy" : rate >= 5 ? "fair" : "attention" };
}

// ---------- unusual spending ----------
export interface Unusual {
  category_id: string | null;
  name: string;
  current: number;
  average: number;
}

/**
 * Categories where this month's spend is >1.5x the category's own average AND >= ₹500 higher.
 * The average only uses previous months in which that category had spend, and needs at
 * least 2 such months, so brand-new or irregular categories do not raise false alarms.
 */
export function unusualSpending(
  txns: Pick<Txn, "type" | "amount_paise" | "category_id" | "occurred_on">[],
  categories: Pick<Category, "id" | "name">[],
  today: string,
  lookback = 3,
): Unusual[] {
  const cur = startOfMonth(today);
  const curTotals = new Map(
    expenseByCategory(txns.filter((t) => startOfMonth(t.occurred_on) === cur), categories).map((c) => [c.category_id, c]),
  );
  const prevMonths = Array.from({ length: lookback }, (_, i) => addMonths(cur, -(i + 1)));
  const prevByCat = new Map<string | null, { sum: number; months: number }>();
  for (const m of prevMonths) {
    for (const c of expenseByCategory(txns.filter((t) => startOfMonth(t.occurred_on) === m), categories)) {
      const e = prevByCat.get(c.category_id) ?? { sum: 0, months: 0 };
      e.sum += c.total;
      e.months += 1;
      prevByCat.set(c.category_id, e);
    }
  }
  const out: Unusual[] = [];
  for (const [id, c] of curTotals) {
    const hist = prevByCat.get(id);
    if (!hist || hist.months < 2) continue;
    const avg = Math.round(hist.sum / hist.months);
    if (avg > 0 && c.total > avg * 1.5 && c.total - avg >= 50_000) {
      out.push({ category_id: id, name: c.name, current: c.total, average: avg });
    }
  }
  return out.sort((a, b) => b.current - b.average - (a.current - a.average));
}

// ---------- invoices / outstanding ----------
export const outstandingOf = (i: Pick<Invoice, "total_paise" | "paid_paise" | "status">) =>
  i.status === "void" ? 0 : i.total_paise - i.paid_paise;

/** Total still to be collected (sale) or paid (purchase). Void invoices never count. */
export function totalOutstanding(invoices: Pick<Invoice, "kind" | "total_paise" | "paid_paise" | "status">[], kind: "sale" | "purchase") {
  return sumPaise(invoices.filter((i) => i.kind === kind).map(outstandingOf));
}

export function outstandingByParty(
  invoices: Pick<Invoice, "kind" | "customer_id" | "supplier_id" | "total_paise" | "paid_paise" | "status">[],
  kind: "sale" | "purchase",
): Map<string, number> {
  const map = new Map<string, number>();
  for (const i of invoices) {
    if (i.kind !== kind) continue;
    const id = kind === "sale" ? i.customer_id : i.supplier_id;
    if (!id) continue;
    map.set(id, (map.get(id) ?? 0) + outstandingOf(i));
  }
  return map;
}

export function overdue(invoices: Invoice[], today: string): Invoice[] {
  return invoices.filter((i) => i.status !== "void" && i.status !== "paid" && i.due_date && i.due_date < today);
}

// ---------- inventory ----------
export function lowStock<P extends Pick<Product, "is_service" | "is_active" | "stock_qty" | "low_stock_threshold">>(products: P[]): P[] {
  return products.filter((p) => p.is_active && !p.is_service && p.stock_qty <= p.low_stock_threshold);
}

/** Value of stock on hand at purchase price, in paise. */
export function stockValue(products: Pick<Product, "is_service" | "stock_qty" | "purchase_price_paise">[]): number {
  let total = 0n;
  for (const p of products) {
    if (p.is_service) continue;
    // stock has up to 3 decimals: value = round(stock * price)
    total += BigInt(Math.round(p.stock_qty * 1000)) * BigInt(p.purchase_price_paise);
  }
  return Number((total + 500n) / 1000n);
}

// ---------- profit & loss ----------
export interface ProfitAndLoss {
  revenue: number; // sales (ex-GST) + other income
  salesRevenue: number;
  otherIncome: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
  cashReceived: number; // cash actually collected (income transactions)
  cashPaidOut: number; // cash actually paid out (expenses net of refunds)
  outstandingFromCustomers: number;
  outstandingToSuppliers: number;
  expensesByCategory: CategoryTotal[];
}

export interface PnLInput {
  from: string;
  to: string;
  invoices: Invoice[];
  items: Pick<InvoiceItem, "invoice_id" | "quantity" | "unit_cost_paise">[];
  txns: Txn[];
  categories: Category[];
}

/**
 * Gross profit = Revenue - Cost of Goods Sold
 * Net profit   = Gross profit - Operating expenses
 *
 * - Revenue is recognised when a sale is made (invoice date), excluding GST, whether or not it is paid.
 * - Direct income entries not linked to an invoice are added as other income.
 * - COGS = quantity x cost snapshot of items sold. Inventory purchases are NOT expenses until sold.
 * - Operating expenses = expenses (net of refunds) outside inventory categories.
 * - Cash received / paid out are reported separately; unpaid invoices are never cash.
 */
export function profitAndLoss(input: PnLInput): ProfitAndLoss {
  const { from, to, invoices, items, txns, categories } = input;
  const inRange = (d: string) => d >= from && d <= to;
  const catById = new Map(categories.map((c) => [c.id, c]));

  const sales = invoices.filter((i) => i.kind === "sale" && i.status !== "void" && inRange(i.issue_date));
  const saleIds = new Set(sales.map((i) => i.id));
  const salesRevenue = sumPaise(sales.map((i) => i.subtotal_paise));

  let cogs = 0n;
  for (const it of items) {
    if (!saleIds.has(it.invoice_id)) continue;
    cogs += (BigInt(Math.round(it.quantity * 1000)) * BigInt(it.unit_cost_paise) + 500n) / 1000n;
  }

  const periodTxns = txns.filter((t) => inRange(t.occurred_on));
  const otherIncome = sumPaise(periodTxns.filter((t) => t.type === "income" && !t.invoice_id).map((t) => t.amount_paise));
  const isOpex = (t: Txn) => {
    const c = t.category_id ? catById.get(t.category_id) : undefined;
    return !(c && c.is_inventory);
  };
  const opexTxns = periodTxns.filter(isOpex);
  const operatingExpenses = summarize(opexTxns).expense;

  const revenue = salesRevenue + otherIncome;
  const cogsN = Number(cogs);
  const grossProfit = revenue - cogsN;
  const cash = summarize(periodTxns);

  return {
    revenue,
    salesRevenue,
    otherIncome,
    cogs: cogsN,
    grossProfit,
    operatingExpenses,
    netProfit: grossProfit - operatingExpenses,
    cashReceived: cash.income,
    cashPaidOut: cash.expense,
    outstandingFromCustomers: totalOutstanding(invoices, "sale"),
    outstandingToSuppliers: totalOutstanding(invoices, "purchase"),
    expensesByCategory: expenseByCategory(opexTxns, categories),
  };
}

// ---------- account balances (used when computing client-side) ----------
export function accountBalance(
  accountId: string,
  opening: number,
  txns: Pick<Txn, "type" | "amount_paise" | "account_id" | "to_account_id">[],
): number {
  let bal = opening;
  for (const t of txns) {
    if (t.account_id === accountId) {
      if (t.type === "income" || t.type === "refund") bal += t.amount_paise;
      else bal -= t.amount_paise; // expense or transfer out
    } else if (t.to_account_id === accountId && t.type === "transfer") {
      bal += t.amount_paise;
    }
  }
  return bal;
}
