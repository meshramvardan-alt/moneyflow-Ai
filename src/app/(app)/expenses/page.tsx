import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getCategories, getTransactionsSince, nameMap } from "@/lib/data";
import { formatDate, resolveRange, todayISO } from "@/lib/dates";
import { expenseByCategory, summarize } from "@/lib/finance";
import { formatINR } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/types";
import { Alert, EmptyState, Money, PageHeader, Panel, StatCard, Table, Td, Th, Badge } from "@/components/ui/misc";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ActionForm } from "@/components/action-form";
import { DateRangeFilter } from "@/components/date-range-filter";
import { CategoryPie } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { createTransactionAction } from "@/lib/actions/transactions";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const today = todayISO();
  const range = resolveRange(sp.preset, sp.from, sp.to, today);
  const [accounts, categories, txns] = await Promise.all([getAccounts(ctx), getCategories(ctx), getTransactionsSince(ctx, range.from, range.to)]);
  const expenseCats = categories.filter((c) => c.kind === "expense");
  const catNames = nameMap(categories);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const expenses = txns.filter((t) => t.type === "expense" || t.type === "refund");
  const operating = expenses.filter((t) => !(t.category_id && catById.get(t.category_id)?.is_inventory));
  const byCat = expenseByCategory(expenses, categories);
  const sum = summarize(expenses);
  const opex = summarize(operating).expense;
  const acctNames = new Map(accounts.map((a) => [a.account_id, a.name]));

  return (
    <>
      <PageHeader title="Expenses" description="Rent, electricity, salaries, stock purchases and everything else you spend on." />
      <div className="mb-5"><DateRangeFilter basePath="/expenses" range={range} /></div>
      {ctx.business.type !== "business" && <div className="mb-5"><Alert tone="amber">You are in your personal workspace. These are your personal expenses. Switch to a business for business categories.</Alert></div>}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Total spent" value={formatINR(sum.expense)} sub={range.label} tone="negative" />
        <StatCard label="Operating expenses" value={formatINR(opex)} sub="Excludes inventory purchases, which become cost of goods when sold" />
        <StatCard label="Entries" value={String(expenses.length)} />
      </div>

      <div className="mb-6">
        <Panel title="Add an expense" defaultOpen>
          <ActionForm action={createTransactionAction} submitLabel="Save expense" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <input type="hidden" name="type" value="expense" />
            <input type="hidden" name="stay" value="1" />
            <Field label="Category">
              <Select name="category_id" defaultValue="">
                <option value="">Uncategorised</option>
                {expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Amount (₹)"><Input name="amount" inputMode="decimal" required placeholder="0.00" /></Field>
            <Field label="Date"><Input name="occurred_on" type="date" required defaultValue={today} /></Field>
            <Field label="Paid from">
              <Select name="account_id" required>{accounts.filter((a) => !a.is_archived).map((a) => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}</Select>
            </Field>
            <Field label="Payment method"><Select name="payment_method" defaultValue="cash">{PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select></Field>
            <Field label="Description"><Input name="description" maxLength={200} placeholder="Shop rent for December" /></Field>
            <Field label="Notes" className="sm:col-span-2 lg:col-span-3"><Textarea name="notes" maxLength={1000} /></Field>
          </ActionForm>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader title="By category" description={range.label} />
          <CardBody>{byCat.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">No expenses in this period.</p> : <CategoryPie data={byCat} />}</CardBody>
        </Card>
        <div className="lg:col-span-3">
          {expenses.length === 0 ? (
            <EmptyState title="No expenses in this period" />
          ) : (
            <Card>
              <Table>
                <thead><tr><Th>Date</Th><Th>Description</Th><Th>Category</Th><Th>Account</Th><Th className="text-right">Amount</Th></tr></thead>
                <tbody>
                  {expenses.slice(0, 100).map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <Td className="whitespace-nowrap text-slate-600">{formatDate(t.occurred_on)}</Td>
                      <Td className="font-medium">{t.description ?? "—"} {t.type === "refund" && <Badge tone="green">Refund</Badge>}</Td>
                      <Td className="text-slate-600">{t.category_id ? catNames.get(t.category_id) : "Uncategorised"}</Td>
                      <Td className="text-slate-600">{acctNames.get(t.account_id) ?? "—"}</Td>
                      <Td className="text-right"><Money paise={t.type === "refund" ? t.amount_paise : -t.amount_paise} tone={t.type === "refund" ? "income" : "expense"} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <div className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
                Showing up to 100 entries. <Button asChild variant="ghost" size="sm"><Link href="/transactions?type=expense">Open full list to edit or delete</Link></Button>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
