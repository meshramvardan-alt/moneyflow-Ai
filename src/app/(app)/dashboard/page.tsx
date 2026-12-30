import Link from "next/link";
import type { Metadata } from "next";
import { ArrowDownLeft, ArrowUpRight, Clock, PiggyBank, Scale, TrendingUp, Wallet } from "lucide-react";
import { requireContext } from "@/lib/auth/context";
import {
  getAccounts, getCategories, getInvoices, getInvoiceItems, getTransactions, getTransactionsSince, nameMap,
} from "@/lib/data";
import { addMonths, formatDate, monthLabel, resolveRange, startOfMonth, todayISO } from "@/lib/dates";
import { expenseByCategory, monthlySeries, profitAndLoss, summarize, totalOutstanding } from "@/lib/finance";
import { formatINR, percentOf } from "@/lib/money";
import { generateNotifications } from "@/lib/notifications";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, EmptyState, Money, PageHeader, StatCard } from "@/components/ui/misc";
import { DateRangeFilter } from "@/components/date-range-filter";
import { CashFlowChart, CategoryPie, IncomeExpenseChart } from "@/components/charts";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const today = todayISO();
  const range = resolveRange(sp.preset, sp.from, sp.to, today);
  const isBusiness = ctx.business.type === "business";

  // Keeps recurring entries, budget alerts and reminders up to date. Never blocks the page.
  try {
    await generateNotifications(ctx);
  } catch (e) {
    console.error("notification generation failed", e);
  }

  const chartFrom = addMonths(startOfMonth(today), -5);
  const monthStart = startOfMonth(today);
  const [accounts, categories, txnsHistory, periodTxns, recent, invoices] = await Promise.all([
    getAccounts(ctx),
    getCategories(ctx),
    getTransactionsSince(ctx, chartFrom < range.from ? chartFrom : range.from),
    getTransactionsSince(ctx, range.from, range.to),
    getTransactions(ctx, { limit: 8 }),
    isBusiness ? getInvoices(ctx) : Promise.resolve([]),
  ]);

  const catNames = nameMap(categories);
  const balance = accounts.filter((a) => !a.is_archived).reduce((s, a) => s + a.balance_paise, 0);
  const period = summarize(periodTxns);
  const series = monthlySeries(txnsHistory, 6, today);
  const thisMonth = series[series.length - 1];
  const lastMonth = series[series.length - 2];
  const topCats = expenseByCategory(periodTxns, categories);

  let netProfit = period.net;
  let profitLabel = "Net savings";
  if (isBusiness) {
    const items = await getInvoiceItems(ctx, invoices.filter((i) => i.issue_date >= range.from && i.issue_date <= range.to).map((i) => i.id));
    netProfit = profitAndLoss({ from: range.from, to: range.to, invoices, items, txns: periodTxns, categories }).netProfit;
    profitLabel = "Net profit";
  }

  const pendingCustomers = totalOutstanding(invoices, "sale");
  const pendingSuppliers = totalOutstanding(invoices, "purchase");
  const monthDelta = (cur: number, prev: number) =>
    prev === 0 ? (cur === 0 ? "No change" : "New this month") : `${cur >= prev ? "+" : ""}${percentOf(cur - prev, Math.abs(prev))}% vs last month`;

  // timeline: group recent transactions by day
  const timeline = new Map<string, typeof recent.rows>();
  for (const t of recent.rows) timeline.set(t.occurred_on, [...(timeline.get(t.occurred_on) ?? []), t]);

  const hasData = txnsHistory.length > 0 || recent.rows.length > 0;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${ctx.business.type === "personal" ? "Personal" : ctx.business.name} · ${range.label}`}
        actions={<Button asChild><Link href="/transactions/new">Add transaction</Link></Button>}
      />
      <div className="mb-6"><DateRangeFilter basePath="/dashboard" range={range} /></div>

      {!hasData && (
        <div className="mb-6">
          <EmptyState
            title="Welcome to MoneyFlow AI"
            description="Add your first income or expense and this dashboard will come alive."
            action={<Button asChild><Link href="/transactions/new">Add your first transaction</Link></Button>}
          />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total available balance" value={formatINR(balance)} sub={`${accounts.filter((a) => !a.is_archived).length} accounts`} icon={<Wallet className="h-4 w-4" />} tone={balance < 0 ? "negative" : "neutral"} />
        <StatCard label="Total income" value={formatINR(period.income)} sub={range.label} tone="positive" icon={<ArrowDownLeft className="h-4 w-4" />} />
        <StatCard label="Total expenses" value={formatINR(period.expense)} sub={period.refunds > 0 ? `After ${formatINR(period.refunds)} refunds` : range.label} tone="negative" icon={<ArrowUpRight className="h-4 w-4" />} />
        <StatCard label={profitLabel} value={formatINR(netProfit)} sub={isBusiness ? "Revenue − cost of goods − operating expenses" : "Income − expenses"} tone={netProfit >= 0 ? "positive" : "negative"} icon={<TrendingUp className="h-4 w-4" />} />
        {isBusiness && (
          <>
            <StatCard label="Pending customer payments" value={formatINR(pendingCustomers)} sub="Still to be collected" icon={<Clock className="h-4 w-4" />} />
            <StatCard label="Pending supplier payments" value={formatINR(pendingSuppliers)} sub="Still to be paid" icon={<Scale className="h-4 w-4" />} />
          </>
        )}
        <StatCard label="Monthly savings" value={formatINR(thisMonth.net)} sub={`Since ${formatDate(monthStart)}`} tone={thisMonth.net >= 0 ? "positive" : "negative"} icon={<PiggyBank className="h-4 w-4" />} />
        <StatCard
          label="This month vs last"
          value={monthDelta(thisMonth.expense, lastMonth.expense).replace(" vs last month", "")}
          sub={`Spending ${formatINR(thisMonth.expense, { showPaise: false })} vs ${formatINR(lastMonth.expense, { showPaise: false })} last month`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Income vs expense" description="Last 6 months" />
          <CardBody>
            <IncomeExpenseChart data={series.map((p) => ({ label: monthLabel(p.month), income: p.income, expense: p.expense }))} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Monthly cash flow" description="Money in minus money out" />
          <CardBody>
            <CashFlowChart data={series.map((p) => ({ label: monthLabel(p.month), net: p.net }))} />
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Expenses by category" description={range.label} />
          <CardBody>
            {topCats.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No expenses in this period.</p> : <CategoryPie data={topCats} />}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Top spending categories" description={range.label} />
          <CardBody>
            {topCats.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">Nothing to show yet.</p>
            ) : (
              <ol className="space-y-4">
                {topCats.slice(0, 5).map((c, i) => (
                  <li key={c.name}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-800">{i + 1}. {c.name}</span>
                      <Money paise={c.total} tone="expense" />
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-danger/80" style={{ width: `${percentOf(c.total, topCats[0].total)}%` }} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent transactions" action={<Button asChild variant="ghost" size="sm"><Link href="/transactions">View all</Link></Button>} />
          <CardBody className="pt-3">
            {recent.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No transactions yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recent.rows.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{t.description || titleCase(t.type)}</p>
                      <p className="text-xs text-slate-500">
                        {formatDate(t.occurred_on)} · {t.category_id ? catNames.get(t.category_id) : titleCase(t.type)} · {titleCase(t.payment_method)}
                      </p>
                    </div>
                    <Money paise={t.type === "expense" ? -t.amount_paise : t.amount_paise} tone={t.type === "transfer" ? "neutral" : t.type === "expense" ? "expense" : "income"} className="shrink-0 text-sm font-semibold" />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Financial activity" description="Latest activity by day" />
          <CardBody>
            {timeline.size === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">Your activity will appear here.</p>
            ) : (
              <ol className="relative ml-2 space-y-5 border-l border-slate-200 pl-6">
                {[...timeline.entries()].map(([day, list]) => {
                  const s = summarize(list);
                  return (
                    <li key={day} className="relative">
                      <span className="absolute -left-[31px] top-1 h-3 w-3 rounded-full border-2 border-white bg-brand ring-1 ring-brand/40" />
                      <p className="text-sm font-semibold text-slate-900">{formatDate(day)}</p>
                      <p className="mt-0.5 text-sm text-slate-600">
                        {list.length} transaction{list.length > 1 ? "s" : ""}
                        {s.income > 0 && <> · <Badge tone="green">in {formatINR(s.income, { showPaise: false })}</Badge></>}
                        {s.expense > 0 && <> · <Badge tone="red">out {formatINR(s.expense, { showPaise: false })}</Badge></>}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
