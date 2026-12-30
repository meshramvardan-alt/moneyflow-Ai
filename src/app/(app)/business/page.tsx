import Link from "next/link";
import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { getCategories, getInvoiceItems, getInvoices, getParties, getProducts, getTransactionsSince, nameMap } from "@/lib/data";
import { addMonths, monthLabel, resolveRange, startOfMonth, todayISO } from "@/lib/dates";
import { lowStock, outstandingByParty, overdue, profitAndLoss, stockValue } from "@/lib/finance";
import { formatINR, percentOf } from "@/lib/money";
import { Alert, Badge, Money, PageHeader, StatCard, Table, Td, Th } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DateRangeFilter } from "@/components/date-range-filter";
import { CategoryPie, IncomeExpenseChart } from "@/components/charts";
import { PnLTable } from "@/components/pnl-table";

export const metadata: Metadata = { title: "Business dashboard" };

export default async function BusinessDashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  if (ctx.business.type !== "business") {
    return (
      <>
        <PageHeader title="Business dashboard" />
        <Alert tone="amber">You are in your personal workspace. Choose a business in the sidebar, or create one in <Link className="font-medium underline" href="/settings">Settings</Link>.</Alert>
      </>
    );
  }
  const today = todayISO();
  const range = resolveRange(sp.preset, sp.from, sp.to, today);
  const from6 = addMonths(startOfMonth(today), -5);

  const [categories, invoices, products, customers, suppliers, txns6] = await Promise.all([
    getCategories(ctx),
    getInvoices(ctx),
    getProducts(ctx),
    getParties(ctx, "customers"),
    getParties(ctx, "suppliers"),
    getTransactionsSince(ctx, from6 < range.from ? from6 : range.from),
  ]);
  const items = await getInvoiceItems(ctx, invoices.filter((i) => i.kind === "sale" && i.issue_date >= range.from && i.issue_date <= range.to).map((i) => i.id));
  const periodTxns = txns6.filter((t) => t.occurred_on >= range.from && t.occurred_on <= range.to);
  const pnl = profitAndLoss({ from: range.from, to: range.to, invoices, items, txns: periodTxns, categories });

  // 6-month revenue vs operating cost trend
  const months = Array.from({ length: 6 }, (_, i) => addMonths(startOfMonth(today), i - 5));
  const trend = months.map((m) => {
    const end = addMonths(m, 1);
    const rev = invoices.filter((i) => i.kind === "sale" && i.status !== "void" && i.issue_date >= m && i.issue_date < end).reduce((s, i) => s + i.subtotal_paise, 0);
    const exp = profitAndLoss({ from: m, to: addMonths(end, 0), invoices: [], items: [], txns: txns6.filter((t) => t.occurred_on >= m && t.occurred_on < end), categories }).operatingExpenses;
    return { label: monthLabel(m), income: rev, expense: exp };
  });

  const owedByCustomer = [...outstandingByParty(invoices, "sale").entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const owedToSupplier = [...outstandingByParty(invoices, "purchase").entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const custNames = nameMap(customers);
  const supNames = nameMap(suppliers);
  const late = overdue(invoices.filter((i) => i.kind === "sale"), today);
  const low = lowStock(products);
  const margin = pnl.revenue > 0 ? percentOf(pnl.netProfit, pnl.revenue) : 0;

  return (
    <>
      <PageHeader title="Business dashboard" description={`${ctx.business.name} · ${range.label}`} actions={<Button asChild><Link href="/sales">Record a sale</Link></Button>} />
      <div className="mb-6"><DateRangeFilter basePath="/business" range={range} /></div>

      {(late.length > 0 || low.length > 0) && (
        <div className="mb-6 grid gap-3 md:grid-cols-2">
          {late.length > 0 && <Alert tone="red"><strong>{late.length} overdue invoice{late.length > 1 ? "s" : ""}.</strong> Customers owe {formatINR(late.reduce((s, i) => s + i.total_paise - i.paid_paise, 0), { showPaise: false })} past the due date. <Link className="underline" href="/sales">Review</Link></Alert>}
          {low.length > 0 && <Alert tone="amber"><strong>{low.length} product{low.length > 1 ? "s" : ""} running low.</strong> {low.slice(0, 3).map((p) => p.name).join(", ")}{low.length > 3 ? "…" : ""} <Link className="underline" href="/inventory">Restock</Link></Alert>}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue" value={formatINR(pnl.revenue)} sub="Sales made (excluding GST), paid or not" />
        <StatCard label="Cash received" value={formatINR(pnl.cashReceived)} sub="Money actually collected" tone="positive" />
        <StatCard label="Gross profit" value={formatINR(pnl.grossProfit)} sub="Revenue − cost of goods sold" tone={pnl.grossProfit >= 0 ? "positive" : "negative"} />
        <StatCard label="Net profit" value={formatINR(pnl.netProfit)} sub={pnl.revenue > 0 ? `${margin}% of revenue` : "Gross profit − operating expenses"} tone={pnl.netProfit >= 0 ? "positive" : "negative"} />
        <StatCard label="Operating expenses" value={formatINR(pnl.operatingExpenses)} tone="negative" />
        <StatCard label="Customers owe you" value={formatINR(pnl.outstandingFromCustomers)} sub="Outstanding, not yet cash" tone={pnl.outstandingFromCustomers > 0 ? "negative" : "neutral"} />
        <StatCard label="You owe suppliers" value={formatINR(pnl.outstandingToSuppliers)} tone={pnl.outstandingToSuppliers > 0 ? "negative" : "neutral"} />
        <StatCard label="Stock on hand" value={formatINR(stockValue(products.filter((p) => p.is_active)))} sub="At purchase price" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profit and loss" description={range.label} />
          <CardBody><PnLTable pnl={pnl} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Revenue vs operating expenses" description="Last 6 months (ex-GST)" />
          <CardBody><IncomeExpenseChart data={trend} /></CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Biggest customer balances" action={<Button asChild variant="ghost" size="sm"><Link href="/customers">All customers</Link></Button>} />
          <CardBody className="pt-2">
            {owedByCustomer.length === 0 ? <p className="py-4 text-sm text-slate-500">Nobody owes you anything right now.</p> : (
              <Table><tbody>{owedByCustomer.map(([id, v]) => (
                <tr key={id}><Td><Link className="font-medium text-navy-700 hover:underline" href={`/customers/${id}`}>{custNames.get(id) ?? "Customer"}</Link></Td><Td className="text-right"><Money paise={v} tone="expense" /></Td></tr>
              ))}</tbody></Table>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Biggest supplier balances" action={<Button asChild variant="ghost" size="sm"><Link href="/suppliers">All suppliers</Link></Button>} />
          <CardBody className="pt-2">
            {owedToSupplier.length === 0 ? <p className="py-4 text-sm text-slate-500">You do not owe any supplier.</p> : (
              <Table><tbody>{owedToSupplier.map(([id, v]) => (
                <tr key={id}><Td><Link className="font-medium text-navy-700 hover:underline" href={`/suppliers/${id}`}>{supNames.get(id) ?? "Supplier"}</Link></Td><Td className="text-right"><Money paise={v} tone="expense" /></Td></tr>
              ))}</tbody></Table>
            )}
          </CardBody>
        </Card>
      </div>

      {pnl.expensesByCategory.length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Where operating money went" description={range.label} />
          <CardBody><CategoryPie data={pnl.expensesByCategory} /></CardBody>
        </Card>
      )}
      <p className="mt-6 text-xs text-slate-500"><Badge>Tip</Badge> Revenue counts a sale when you make it. Cash received counts only money that actually came in. Inventory purchases are not an expense until the goods are sold.</p>
    </>
  );
}
