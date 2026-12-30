import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getInvoices, getParties, getProducts, nameMap } from "@/lib/data";
import { startOfMonth, todayISO } from "@/lib/dates";
import { totalOutstanding } from "@/lib/finance";
import { formatINR, sumPaise } from "@/lib/money";
import { Alert, EmptyState, PageHeader, Panel, StatCard } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { InvoiceForm } from "@/components/invoice-form";
import { InvoiceTable } from "@/components/invoice-table";
import { createInvoiceAction } from "@/lib/actions/ops";

export const metadata: Metadata = { title: "Sales" };

export default async function SalesPage() {
  const ctx = await requireContext();
  if (ctx.business.type !== "business") {
    return (
      <>
        <PageHeader title="Sales" />
        <Alert tone="amber">Sales belong to a business workspace. Pick one in the sidebar, or create a business in Settings.</Alert>
      </>
    );
  }
  const today = todayISO();
  const [invoices, customers, products, accounts] = await Promise.all([
    getInvoices(ctx, { kind: "sale" }),
    getParties(ctx, "customers"),
    getProducts(ctx),
    getAccounts(ctx),
  ]);
  const live = invoices.filter((i) => i.status !== "void");
  const monthStart = startOfMonth(today);
  const todaySales = sumPaise(live.filter((i) => i.issue_date === today).map((i) => i.total_paise));
  const monthSales = sumPaise(live.filter((i) => i.issue_date >= monthStart).map((i) => i.total_paise));
  const monthCollected = sumPaise(live.filter((i) => i.issue_date >= monthStart).map((i) => i.paid_paise));

  return (
    <>
      <PageHeader title="Sales" description="Record sales, collect payments and see who still owes you." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sales today" value={formatINR(todaySales)} sub="Including GST" tone="positive" />
        <StatCard label="Sales this month" value={formatINR(monthSales)} sub="Including GST" />
        <StatCard label="Cash received (this month's sales)" value={formatINR(monthCollected)} tone="positive" />
        <StatCard label="Still to collect" value={formatINR(totalOutstanding(invoices, "sale"))} sub="All unpaid and part-paid sales" tone="negative" />
      </div>

      <div className="mb-6">
        <Panel title="Record a sale" defaultOpen>
          <InvoiceForm
            kind="sale"
            action={createInvoiceAction.bind(null, "sale")}
            products={products.filter((p) => p.is_active)}
            parties={customers.map((c) => ({ id: c.id, name: c.name }))}
            accounts={accounts.filter((a) => !a.is_archived).map((a) => ({ id: a.account_id, name: a.name }))}
            today={today}
          />
        </Panel>
      </div>

      <h2 className="mb-3 text-lg font-semibold">Sales history</h2>
      {invoices.length === 0 ? (
        <EmptyState title="No sales yet" description="Your first sale will show up here." />
      ) : (
        <Card><InvoiceTable invoices={invoices} partyNames={nameMap(customers)} today={today} /></Card>
      )}
    </>
  );
}
