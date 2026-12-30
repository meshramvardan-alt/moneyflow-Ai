/**
 * Report builders. Pure functions: take already-fetched rows and return a table-shaped
 * ReportData that the screen, CSV, Excel and PDF exporters all render identically.
 */
import { formatDate, monthLabel, startOfMonth, startOfWeek } from "./dates";
import { expenseByCategory, profitAndLoss, summarize, outstandingOf } from "./finance";
import { percentOf } from "./money";
import type { Category, Invoice, InvoiceItem, Txn } from "./types";

export type ColumnKind = "text" | "money" | "int" | "percent";
export interface Column {
  key: string;
  header: string;
  kind: ColumnKind;
}
export interface ReportData {
  title: string;
  subtitle: string;
  columns: Column[];
  rows: Record<string, string | number>[];
  totals?: Record<string, string | number>;
  note?: string;
}

export const REPORT_TYPES = [
  { value: "daily", label: "Daily report" },
  { value: "weekly", label: "Weekly report" },
  { value: "monthly", label: "Monthly report" },
  { value: "annual", label: "Annual report" },
  { value: "pnl", label: "Profit and loss statement" },
  { value: "cashflow", label: "Cash flow statement" },
  { value: "expenses", label: "Expense breakdown" },
  { value: "sales", label: "Sales report" },
] as const;
export type ReportType = (typeof REPORT_TYPES)[number]["value"];
export const isReportType = (v: unknown): v is ReportType => REPORT_TYPES.some((t) => t.value === v);

type Granularity = "daily" | "weekly" | "monthly" | "annual";

function bucketKey(date: string, g: Granularity): string {
  switch (g) {
    case "daily": return date;
    case "weekly": return startOfWeek(date);
    case "monthly": return startOfMonth(date);
    case "annual": return date.slice(0, 4);
  }
}
function bucketLabel(key: string, g: Granularity): string {
  switch (g) {
    case "daily": return formatDate(key);
    case "weekly": return `Week of ${formatDate(key)}`;
    case "monthly": return monthLabel(key);
    case "annual": return key;
  }
}

/** Income / expense / net grouped by day, week, month or year. */
export function periodReport(g: Granularity, txns: Txn[], range: { from: string; to: string; label: string }): ReportData {
  const buckets = new Map<string, Txn[]>();
  for (const t of txns) {
    if (t.occurred_on < range.from || t.occurred_on > range.to) continue;
    const k = bucketKey(t.occurred_on, g);
    buckets.set(k, [...(buckets.get(k) ?? []), t]);
  }
  const keys = [...buckets.keys()].sort();
  const rows = keys.map((k) => {
    const s = summarize(buckets.get(k)!);
    return { period: bucketLabel(k, g), income: s.income, expense: s.expense, net: s.net, count: buckets.get(k)!.length };
  });
  const all = summarize(txns.filter((t) => t.occurred_on >= range.from && t.occurred_on <= range.to));
  const names = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", annual: "Annual" } as const;
  return {
    title: `${names[g]} report`,
    subtitle: `${range.label} (${formatDate(range.from)} to ${formatDate(range.to)})`,
    columns: [
      { key: "period", header: "Period", kind: "text" },
      { key: "income", header: "Income", kind: "money" },
      { key: "expense", header: "Expenses", kind: "money" },
      { key: "net", header: "Net", kind: "money" },
      { key: "count", header: "Transactions", kind: "int" },
    ],
    rows,
    totals: { period: "Total", income: all.income, expense: all.expense, net: all.net, count: rows.reduce((s, r) => s + r.count, 0) },
    note: "Expenses are net of refunds. Transfers between your own accounts are not income or expense.",
  };
}

export function pnlReport(input: {
  range: { from: string; to: string; label: string };
  invoices: Invoice[];
  items: Pick<InvoiceItem, "invoice_id" | "quantity" | "unit_cost_paise">[];
  txns: Txn[];
  categories: Category[];
}): ReportData {
  const p = profitAndLoss({ ...input, from: input.range.from, to: input.range.to });
  const line = (item: string, amount: number) => ({ item, amount });
  return {
    title: "Profit and loss statement",
    subtitle: `${input.range.label} (${formatDate(input.range.from)} to ${formatDate(input.range.to)})`,
    columns: [
      { key: "item", header: "Line", kind: "text" },
      { key: "amount", header: "Amount", kind: "money" },
    ],
    rows: [
      line("Sales revenue (excluding GST)", p.salesRevenue),
      line("Other income", p.otherIncome),
      line("Total revenue", p.revenue),
      line("Cost of goods sold", -p.cogs),
      line("Gross profit", p.grossProfit),
      ...p.expensesByCategory.map((c) => line(`  ${c.name}`, -c.total)),
      line("Total operating expenses", -p.operatingExpenses),
      line("Net profit", p.netProfit),
      line("", 0),
      line("Memo: cash received in period", p.cashReceived),
      line("Memo: cash paid out in period", -p.cashPaidOut),
      line("Memo: customers still owe", p.outstandingFromCustomers),
      line("Memo: owed to suppliers", p.outstandingToSuppliers),
    ],
    note: "Revenue is counted when a sale is made. Unpaid invoices are not cash. Inventory purchases become cost of goods only when sold.",
  };
}

export function cashFlowReport(input: { range: { from: string; to: string; label: string }; txns: Txn[]; categories: Category[] }): ReportData {
  const inRange = input.txns.filter((t) => t.occurred_on >= input.range.from && t.occurred_on <= input.range.to);
  const invoiceReceipts = inRange.filter((t) => t.type === "income" && t.invoice_id).reduce((s, t) => s + t.amount_paise, 0);
  const otherIncome = inRange.filter((t) => t.type === "income" && !t.invoice_id).reduce((s, t) => s + t.amount_paise, 0);
  const refunds = inRange.filter((t) => t.type === "refund").reduce((s, t) => s + t.amount_paise, 0);
  const byCat = expenseByCategory(inRange.filter((t) => t.type === "expense"), input.categories);
  const paidOut = byCat.reduce((s, c) => s + c.total, 0);
  const net = invoiceReceipts + otherIncome + refunds - paidOut;
  const line = (item: string, amount: number) => ({ item, amount });
  return {
    title: "Cash flow statement",
    subtitle: `${input.range.label} (${formatDate(input.range.from)} to ${formatDate(input.range.to)})`,
    columns: [
      { key: "item", header: "Line", kind: "text" },
      { key: "amount", header: "Amount", kind: "money" },
    ],
    rows: [
      line("Cash in: payments received from customers", invoiceReceipts),
      line("Cash in: other income", otherIncome),
      line("Cash in: refunds received", refunds),
      line("Total cash in", invoiceReceipts + otherIncome + refunds),
      ...byCat.map((c) => line(`Cash out: ${c.name}`, -c.total)),
      line("Total cash out", -paidOut),
      line("Net change in cash", net),
    ],
    note: "Only money that actually moved. Unpaid invoices and transfers between your own accounts are excluded.",
  };
}

export function expenseReport(input: { range: { from: string; to: string; label: string }; txns: Txn[]; categories: Category[] }): ReportData {
  const inRange = input.txns.filter((t) => t.occurred_on >= input.range.from && t.occurred_on <= input.range.to);
  const cats = expenseByCategory(inRange, input.categories);
  const total = cats.reduce((s, c) => s + c.total, 0);
  return {
    title: "Expense breakdown",
    subtitle: `${input.range.label} (${formatDate(input.range.from)} to ${formatDate(input.range.to)})`,
    columns: [
      { key: "category", header: "Category", kind: "text" },
      { key: "amount", header: "Amount", kind: "money" },
      { key: "share", header: "Share", kind: "percent" },
    ],
    rows: cats.map((c) => ({ category: c.name, amount: c.total, share: percentOf(c.total, total) })),
    totals: { category: "Total", amount: total, share: total > 0 ? 100 : 0 },
    note: "Refunds are subtracted from their category.",
  };
}

export function salesReport(input: {
  range: { from: string; to: string; label: string };
  invoices: Invoice[];
  customerNames: Map<string, string>;
}): ReportData {
  const sales = input.invoices
    .filter((i) => i.kind === "sale" && i.status !== "void" && i.issue_date >= input.range.from && i.issue_date <= input.range.to)
    .sort((a, b) => (a.issue_date < b.issue_date ? -1 : a.issue_date > b.issue_date ? 1 : a.number.localeCompare(b.number)));
  const sum = (f: (i: Invoice) => number) => sales.reduce((s, i) => s + f(i), 0);
  return {
    title: "Sales report",
    subtitle: `${input.range.label} (${formatDate(input.range.from)} to ${formatDate(input.range.to)})`,
    columns: [
      { key: "date", header: "Date", kind: "text" },
      { key: "number", header: "Invoice", kind: "text" },
      { key: "customer", header: "Customer", kind: "text" },
      { key: "subtotal", header: "Subtotal", kind: "money" },
      { key: "gst", header: "GST", kind: "money" },
      { key: "total", header: "Total", kind: "money" },
      { key: "paid", header: "Paid", kind: "money" },
      { key: "balance", header: "Balance", kind: "money" },
    ],
    rows: sales.map((i) => ({
      date: formatDate(i.issue_date),
      number: i.number,
      customer: (i.customer_id && input.customerNames.get(i.customer_id)) || "Walk-in",
      subtotal: i.subtotal_paise,
      gst: i.gst_paise,
      total: i.total_paise,
      paid: i.paid_paise,
      balance: outstandingOf(i),
    })),
    totals: { date: "Total", number: "", customer: "", subtotal: sum((i) => i.subtotal_paise), gst: sum((i) => i.gst_paise), total: sum((i) => i.total_paise), paid: sum((i) => i.paid_paise), balance: sum(outstandingOf) },
  };
}
