import "server-only";
import type { AppContext } from "@/lib/auth/context";
import {
  getBudgets, getCategories, getInvoiceItems, getInvoices, getParties, getProducts, getRecurring, getTransactionsSince, nameMap,
} from "@/lib/data";
import { addMonths, endOfMonth, isISODate, startOfMonth, todayISO } from "@/lib/dates";
import {
  budgetStatuses, categoryComparison, expenseByCategory, forecastNextMonthSavings, lowStock, monthlyEquivalent, monthlySeries,
  outstandingByParty, profitAndLoss, summarize, totalOutstanding,
} from "@/lib/finance";
import { formatINR } from "@/lib/money";

/**
 * The assistant never sees raw tables and never calculates. Each tool runs tested code against the
 * signed-in user's business (the business id comes from the session, never from the model) and
 * returns ready-formatted figures. Free-text fields (descriptions, notes) are deliberately not
 * returned so stored text cannot inject instructions into the model.
 */

const money = (p: number) => ({ paise: p, text: formatINR(p) });

export const TOOL_DEFS = [
  {
    name: "get_period_summary",
    description: "Income, expenses and net savings between two dates, plus the top expense categories.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Start date YYYY-MM-DD" },
        to: { type: "string", description: "End date YYYY-MM-DD" },
      },
      required: ["from", "to"],
    },
  },
  {
    name: "get_month_comparison",
    description: "Spending per category for a month versus the month before, showing which expenses increased. Month defaults to the current month.",
    parameters: { type: "object", properties: { month: { type: "string", description: "Any date inside the month, YYYY-MM-DD" } } },
  },
  {
    name: "get_profit_and_loss",
    description: "Business profit and loss between two dates: revenue, cost of goods sold, gross profit, operating expenses, net profit, cash received. Business workspaces only.",
    parameters: {
      type: "object",
      properties: { from: { type: "string" }, to: { type: "string" } },
      required: ["from", "to"],
    },
  },
  {
    name: "get_outstanding_payments",
    description: "How much customers owe the business and how much the business owes suppliers, with the largest balances. Business workspaces only.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_savings_forecast",
    description: "Estimated savings for next month based on the average of recent complete months, plus recent monthly income and expenses.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_budget_status",
    description: "Budgets for the current month with amount spent, remaining and whether they are close to or over the limit.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_low_stock",
    description: "Products at or below their low-stock level. Business workspaces only.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_recurring_commitments",
    description: "Active recurring expenses and subscriptions with their monthly cost.",
    parameters: { type: "object", properties: {} },
  },
] as const;

type Args = Record<string, unknown>;

function dateArg(v: unknown, fallback: string): string {
  return typeof v === "string" && isISODate(v) ? v : fallback;
}

export async function runTool(ctx: AppContext, name: string, args: Args): Promise<unknown> {
  const today = todayISO();
  const isBusiness = ctx.business.type === "business";
  const businessOnly = { error: "This question needs a business workspace. The user is in their personal workspace." };

  switch (name) {
    case "get_period_summary": {
      const from = dateArg(args.from, startOfMonth(today));
      const to = dateArg(args.to, today);
      if (from > to) return { error: "from must not be after to" };
      const [txns, cats] = await Promise.all([getTransactionsSince(ctx, from, to), getCategories(ctx)]);
      const s = summarize(txns);
      return {
        from, to,
        transactions: txns.length,
        income: money(s.income),
        expenses: money(s.expense),
        refunds: money(s.refunds),
        net_savings: money(s.net),
        top_expense_categories: expenseByCategory(txns, cats).slice(0, 5).map((c) => ({ category: c.name, amount: money(c.total) })),
        note: txns.length === 0 ? "No transactions in this period." : undefined,
      };
    }
    case "get_month_comparison": {
      const month = startOfMonth(dateArg(args.month, today));
      const [txns, cats] = await Promise.all([getTransactionsSince(ctx, addMonths(month, -1), endOfMonth(month)), getCategories(ctx)]);
      return {
        month,
        categories: categoryComparison(txns, cats, month)
          .filter((c) => c.current > 0 || c.previous > 0)
          .slice(0, 10)
          .map((c) => ({ category: c.name, this_month: money(c.current), last_month: money(c.previous), change: money(c.change), increased: c.change > 0 })),
      };
    }
    case "get_profit_and_loss": {
      if (!isBusiness) return businessOnly;
      const from = dateArg(args.from, startOfMonth(today));
      const to = dateArg(args.to, today);
      if (from > to) return { error: "from must not be after to" };
      const [invoices, cats, txns] = await Promise.all([getInvoices(ctx), getCategories(ctx), getTransactionsSince(ctx, from, to)]);
      const items = await getInvoiceItems(ctx, invoices.filter((i) => i.kind === "sale" && i.issue_date >= from && i.issue_date <= to).map((i) => i.id));
      const p = profitAndLoss({ from, to, invoices, items, txns, categories: cats });
      return {
        from, to,
        revenue: money(p.revenue),
        cost_of_goods_sold: money(p.cogs),
        gross_profit: money(p.grossProfit),
        operating_expenses: money(p.operatingExpenses),
        net_profit: money(p.netProfit),
        cash_received: money(p.cashReceived),
        customers_still_owe: money(p.outstandingFromCustomers),
        owed_to_suppliers: money(p.outstandingToSuppliers),
        definitions: "Revenue counts sales when made, excluding GST. Unpaid invoices are not cash. Inventory purchases are not expenses until sold.",
      };
    }
    case "get_outstanding_payments": {
      if (!isBusiness) return businessOnly;
      const [invoices, customers, suppliers] = await Promise.all([getInvoices(ctx), getParties(ctx, "customers"), getParties(ctx, "suppliers")]);
      const top = (map: Map<string, number>, names: Map<string, string>) =>
        [...map.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, v]) => ({ name: names.get(id) ?? "Unknown", amount: money(v) }));
      return {
        customers_owe_total: money(totalOutstanding(invoices, "sale")),
        supplier_payable_total: money(totalOutstanding(invoices, "purchase")),
        largest_customer_balances: top(outstandingByParty(invoices, "sale"), nameMap(customers)),
        largest_supplier_balances: top(outstandingByParty(invoices, "purchase"), nameMap(suppliers)),
      };
    }
    case "get_savings_forecast": {
      const txns = await getTransactionsSince(ctx, addMonths(startOfMonth(today), -5));
      const series = monthlySeries(txns, 6, today);
      const f = forecastNextMonthSavings(series);
      return {
        estimated_next_month_savings: f === null ? null : money(f),
        method: "Average net savings (income minus expenses) of up to the last 3 complete months. It is an estimate, not a guarantee.",
        recent_months: series.map((p) => ({ month: p.month, income: money(p.income), expenses: money(p.expense), net: money(p.net) })),
        note: f === null ? "Not enough history to forecast. Add at least one complete month of transactions." : undefined,
      };
    }
    case "get_budget_status": {
      const month = startOfMonth(today);
      const [budgets, txns, cats] = await Promise.all([getBudgets(ctx, month), getTransactionsSince(ctx, month, endOfMonth(month)), getCategories(ctx)]);
      const names = nameMap(cats);
      const list = budgetStatuses(budgets, txns, month);
      return {
        month,
        budgets: list.map((s) => ({ category: names.get(s.budget.category_id) ?? "Category", limit: money(s.budget.limit_paise), spent: money(s.spent), remaining: money(s.remaining), percent_used: s.pct, status: s.state })),
        note: list.length === 0 ? "No budgets are set for this month." : undefined,
      };
    }
    case "get_low_stock": {
      if (!isBusiness) return businessOnly;
      const low = lowStock(await getProducts(ctx));
      return { low_stock_items: low.map((p) => ({ product: p.name, in_stock: p.stock_qty, unit: p.unit, alert_level: p.low_stock_threshold })), count: low.length };
    }
    case "get_recurring_commitments": {
      const rec = (await getRecurring(ctx)).filter((r) => r.is_active && r.type === "expense");
      const total = rec.reduce((s, r) => s + monthlyEquivalent(r.amount_paise, r.frequency), 0);
      return {
        total_per_month: money(total),
        items: rec.map((r) => ({ name: r.description, amount: money(r.amount_paise), every: r.frequency, next_due: r.next_run_on, subscription: r.is_subscription })),
      };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}
