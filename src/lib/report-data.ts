import "server-only";
import type { AppContext } from "@/lib/auth/context";
import { getCategories, getInvoiceItems, getInvoices, getParties, getTransactionsSince, nameMap } from "@/lib/data";
import type { DateRange } from "@/lib/dates";
import { cashFlowReport, expenseReport, pnlReport, periodReport, salesReport, type ReportData, type ReportType } from "@/lib/reports";

/** Loads what a report needs (RLS-scoped to the user's business) and builds it. */
export async function loadReport(ctx: AppContext, type: ReportType, range: DateRange): Promise<ReportData> {
  const [categories, txns] = await Promise.all([getCategories(ctx), getTransactionsSince(ctx, range.from, range.to)]);

  switch (type) {
    case "daily":
    case "weekly":
    case "monthly":
    case "annual":
      return periodReport(type, txns, range);
    case "cashflow":
      return cashFlowReport({ range, txns, categories });
    case "expenses":
      return expenseReport({ range, txns, categories });
    case "sales": {
      const [invoices, customers] = await Promise.all([getInvoices(ctx, { kind: "sale" }), getParties(ctx, "customers")]);
      return salesReport({ range, invoices, customerNames: nameMap(customers) });
    }
    case "pnl": {
      const invoices = await getInvoices(ctx);
      const ids = invoices.filter((i) => i.kind === "sale" && i.issue_date >= range.from && i.issue_date <= range.to).map((i) => i.id);
      const items = await getInvoiceItems(ctx, ids);
      return pnlReport({ range, invoices, items, txns, categories });
    }
  }
}
