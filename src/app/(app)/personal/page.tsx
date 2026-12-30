import Link from "next/link";
import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getBudgets, getCategories, getGoals, getRecurring, getTransactionsSince, nameMap } from "@/lib/data";
import { addMonths, formatDate, isISODate, monthLabel, startOfMonth, todayISO } from "@/lib/dates";
import {
  budgetStatuses, categoryComparison, expenseByCategory, financialHealth, forecastNextMonthSavings, goalProgress, monthlyEquivalent,
  monthlyNeeded, monthlySeries, summarize,
} from "@/lib/finance";
import { formatINR } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert, Badge, EmptyState, Money, PageHeader, Panel, ProgressBar, StatCard, Table, Td, Th } from "@/components/ui/misc";
import { ActionForm, InlineAction } from "@/components/action-form";
import { CategoryPie } from "@/components/charts";
import {
  createGoalAction, createRecurringAction, deleteBudgetAction, deleteGoalAction, deleteRecurringAction, depositGoalAction,
  saveBudgetAction, toggleRecurringAction,
} from "@/lib/actions/personal";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Personal finance" };

export default async function PersonalPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const today = todayISO();
  const month = isISODate(sp.month) ? startOfMonth(sp.month) : startOfMonth(today);
  const isCurrent = month === startOfMonth(today);

  const [accounts, categories, budgets, goals, recurring, txns] = await Promise.all([
    getAccounts(ctx),
    getCategories(ctx),
    getBudgets(ctx, month),
    getGoals(ctx),
    getRecurring(ctx),
    getTransactionsSince(ctx, addMonths(month, -5)),
  ]);
  const expenseCats = categories.filter((c) => c.kind === "expense");
  const catNames = nameMap(categories);
  const monthTxns = txns.filter((t) => startOfMonth(t.occurred_on) === month);
  const sum = summarize(monthTxns);
  const health = financialHealth(sum.income, sum.expense);
  const statuses = budgetStatuses(budgets, txns, month);
  const series = monthlySeries(txns, 6, month);
  const forecast = forecastNextMonthSavings(series);
  const spendByCat = expenseByCategory(monthTxns, categories);
  const comparison = categoryComparison(txns, categories, month).filter((c) => c.current > 0 || c.previous > 0);
  const subs = recurring.filter((r) => r.is_active && r.type === "expense");
  const subsMonthly = subs.reduce((s, r) => s + monthlyEquivalent(r.amount_paise, r.frequency), 0);
  const activeAccounts = accounts.filter((a) => !a.is_archived);

  const healthTone = health.level === "healthy" ? "green" : health.level === "fair" ? "amber" : "red";
  const healthText = { healthy: "Healthy", fair: "Fair", attention: "Needs attention" }[health.level];

  return (
    <>
      <PageHeader
        title="Personal finance"
        description={`Budgets, savings goals and recurring bills · ${monthLabel(month)}`}
        actions={
          <div className="flex items-center gap-2">
            <Button asChild variant="secondary" size="sm"><Link href={`/personal?month=${addMonths(month, -1)}`}>← {monthLabel(addMonths(month, -1))}</Link></Button>
            {!isCurrent && <Button asChild variant="secondary" size="sm"><Link href={`/personal?month=${addMonths(month, 1)}`}>{monthLabel(addMonths(month, 1))} →</Link></Button>}
          </div>
        }
      />

      {ctx.business.type === "business" && (
        <div className="mb-5"><Alert tone="amber">You are viewing a business workspace. Switch to <strong>Personal</strong> in the sidebar to manage your own money separately.</Alert></div>
      )}

      <section aria-labelledby="health" className="mb-8">
        <h2 id="health" className="sr-only">Financial health overview</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Financial health" value={<Badge tone={healthTone} className="px-3 py-1 text-base">{healthText}</Badge>} sub={health.savingsRatePct === null ? "Add income to see your savings rate" : `Savings rate ${health.savingsRatePct}% (aim for 20%+)`} />
          <StatCard label="Income this month" value={formatINR(sum.income)} tone="positive" />
          <StatCard label="Spent this month" value={formatINR(sum.expense)} tone="negative" sub={`Saved ${formatINR(sum.net)}`} />
          <StatCard label="Next-month savings estimate" value={forecast === null ? "Not enough data" : formatINR(forecast)} sub="Average of your last complete months" tone={forecast !== null && forecast < 0 ? "negative" : "neutral"} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="budgets" className="space-y-4">
          <h2 id="budgets" className="text-lg font-semibold">Monthly budgets</h2>
          <Card>
            <CardBody className="space-y-5">
              {statuses.length === 0 ? (
                <p className="text-sm text-slate-500">No budgets for {monthLabel(month)}. Set a spending limit below and you will get a warning before you reach it.</p>
              ) : (
                statuses.map((s) => (
                  <div key={s.budget.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium text-slate-800">{catNames.get(s.budget.category_id) ?? "Category"}</span>
                      <span className="flex items-center gap-2">
                        {s.state === "exceeded" && <Badge tone="red">Over budget</Badge>}
                        {s.state === "warning" && <Badge tone="amber">Nearly used</Badge>}
                        <span className="num text-slate-600">{formatINR(s.spent, { showPaise: false })} / {formatINR(s.budget.limit_paise, { showPaise: false })}</span>
                      </span>
                    </div>
                    <ProgressBar pct={s.pct} state={s.state} />
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                      <span>{s.remaining >= 0 ? `${formatINR(s.remaining, { showPaise: false })} left` : `${formatINR(-s.remaining, { showPaise: false })} over`} · alert at {s.budget.alert_pct}%</span>
                      {ctx.isOwner && <InlineAction label="Remove" variant="ghost" confirmText="Remove this budget?" action={deleteBudgetAction.bind(null, s.budget.id)} />}
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
          <Panel title="Set or change a budget">
            <ActionForm action={saveBudgetAction} submitLabel="Save budget" className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="month" value={month} />
              <Field label="Category">
                <Select name="category_id" required>{expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
              <Field label="Monthly limit (₹)"><Input name="limit" inputMode="decimal" required placeholder="5000" /></Field>
              <Field label="Warn me at (%)" hint="You get a notification at this level."><Input name="alert_pct" type="number" min={1} max={100} defaultValue={80} /></Field>
            </ActionForm>
          </Panel>
        </section>

        <section aria-labelledby="goals" className="space-y-4">
          <h2 id="goals" className="text-lg font-semibold">Savings goals</h2>
          {goals.length === 0 ? (
            <EmptyState title="No savings goals yet" description="Saving for a phone, a trip or an emergency fund? Create a goal and track your progress." />
          ) : (
            goals.map((g) => {
              const p = goalProgress(g);
              const need = monthlyNeeded(p.remaining, g.target_date, today);
              return (
                <Card key={g.id}>
                  <CardBody>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">{g.name} {p.done && <Badge tone="green">Reached</Badge>}</p>
                        <p className="text-sm text-slate-500">{formatINR(g.saved_paise, { showPaise: false })} of {formatINR(g.target_paise, { showPaise: false })}{g.target_date ? ` · by ${formatDate(g.target_date)}` : ""}</p>
                      </div>
                      <span className="num text-lg font-semibold text-brand-dark">{p.pct}%</span>
                    </div>
                    <div className="mt-3"><ProgressBar pct={p.pct} /></div>
                    {need !== null && <p className="mt-2 text-xs text-slate-500">Save about {formatINR(need, { showPaise: false })} a month to get there on time.</p>}
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      <ActionForm action={depositGoalAction} submitLabel="Add money" className="flex items-end gap-2" hideSubmit={false}>
                        <input type="hidden" name="goal_id" value={g.id} />
                        <Input name="amount" inputMode="decimal" placeholder="₹ amount" required className="h-9 w-32" aria-label={`Amount to add to ${g.name}`} />
                      </ActionForm>
                      {ctx.isOwner && <InlineAction label="Delete" confirmText="Delete this goal?" action={deleteGoalAction.bind(null, g.id)} />}
                    </div>
                  </CardBody>
                </Card>
              );
            })
          )}
          <Panel title="New savings goal">
            <ActionForm action={createGoalAction} submitLabel="Create goal" className="grid gap-4 sm:grid-cols-2">
              <Field label="Goal name" className="sm:col-span-2"><Input name="name" required maxLength={80} placeholder="Emergency fund" /></Field>
              <Field label="Target (₹)"><Input name="target" inputMode="decimal" required placeholder="100000" /></Field>
              <Field label="Already saved (₹)"><Input name="saved" inputMode="decimal" placeholder="0" /></Field>
              <Field label="Target date (optional)"><Input name="target_date" type="date" /></Field>
            </ActionForm>
          </Panel>
        </section>
      </div>

      <section aria-labelledby="analysis" className="mt-8 grid gap-6 lg:grid-cols-2">
        <h2 id="analysis" className="sr-only">Monthly spending analysis</h2>
        <Card>
          <CardHeader title="Where your money went" description={monthLabel(month)} />
          <CardBody>{spendByCat.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">No spending recorded this month.</p> : <CategoryPie data={spendByCat} />}</CardBody>
        </Card>
        <Card>
          <CardHeader title="This month vs last month" description="Biggest changes first" />
          <CardBody className="pt-2">
            {comparison.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Not enough data yet.</p> : (
              <Table>
                <thead><tr><Th>Category</Th><Th className="text-right">Last</Th><Th className="text-right">This</Th><Th className="text-right">Change</Th></tr></thead>
                <tbody>
                  {comparison.slice(0, 8).map((c) => (
                    <tr key={c.name}>
                      <Td className="font-medium">{c.name}</Td>
                      <Td className="text-right text-slate-600"><Money paise={c.previous} tone="neutral" showPaise={false} /></Td>
                      <Td className="text-right"><Money paise={c.current} tone="neutral" showPaise={false} /></Td>
                      <Td className="text-right"><Money paise={c.change} tone={c.change > 0 ? "expense" : c.change < 0 ? "income" : "neutral"} showPaise={false} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </CardBody>
        </Card>
      </section>

      <section aria-labelledby="recurring" className="mt-8 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="recurring" className="text-lg font-semibold">Recurring payments and subscriptions</h2>
          <p className="text-sm text-slate-500">Recurring spending: <strong className="num text-slate-900">{formatINR(subsMonthly)}</strong> a month</p>
        </div>
        {recurring.length === 0 ? (
          <EmptyState title="No recurring items" description="Add rent, Netflix, SIPs or your salary. They are added to your transactions automatically on the due date." />
        ) : (
          <Card>
            <Table>
              <thead><tr><Th>Description</Th><Th>Category</Th><Th>Every</Th><Th>Next due</Th><Th className="text-right">Amount</Th><Th className="text-right">Actions</Th></tr></thead>
              <tbody>
                {recurring.map((r) => (
                  <tr key={r.id} className={r.is_active ? "" : "opacity-50"}>
                    <Td><span className="font-medium">{r.description}</span>{r.is_subscription && <Badge tone="blue" className="ml-2">Subscription</Badge>}</Td>
                    <Td className="text-slate-600">{r.category_id ? catNames.get(r.category_id) : "—"}</Td>
                    <Td className="text-slate-600">{titleCase(r.frequency)}</Td>
                    <Td className="whitespace-nowrap text-slate-600">{r.is_active ? formatDate(r.next_run_on) : "Paused"}</Td>
                    <Td className="text-right"><Money paise={r.type === "expense" ? -r.amount_paise : r.amount_paise} tone={r.type === "expense" ? "expense" : "income"} /></Td>
                    <Td className="text-right">
                      <div className="flex justify-end gap-2">
                        <InlineAction variant="secondary" label={r.is_active ? "Pause" : "Resume"} action={toggleRecurringAction.bind(null, r.id, !r.is_active)} />
                        {ctx.isOwner && <InlineAction label="Delete" confirmText="Delete this recurring item? Past transactions are kept." action={deleteRecurringAction.bind(null, r.id)} />}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        )}
        <Panel title="Add a recurring payment or subscription">
          <ActionForm action={createRecurringAction} submitLabel="Add recurring item" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Description"><Input name="description" required maxLength={120} placeholder="Netflix" /></Field>
            <Field label="Type"><Select name="type" defaultValue="expense"><option value="expense">Expense</option><option value="income">Income</option></Select></Field>
            <Field label="Amount (₹)"><Input name="amount" inputMode="decimal" required placeholder="499" /></Field>
            <Field label="Repeats"><Select name="frequency" defaultValue="monthly"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field>
            <Field label="First / next due date"><Input name="next_run_on" type="date" required defaultValue={today} /></Field>
            <Field label="Ends on (optional)"><Input name="end_on" type="date" /></Field>
            <Field label="Account"><Select name="account_id" required>{activeAccounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}</Select></Field>
            <Field label="Category"><Select name="category_id" defaultValue=""><option value="">Uncategorised</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}</Select></Field>
            <Field label="Payment method"><Select name="payment_method" defaultValue="upi">{PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select></Field>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_subscription" className="h-4 w-4 rounded border-slate-300" /> This is a subscription</label>
          </ActionForm>
        </Panel>
      </section>
    </>
  );
}
