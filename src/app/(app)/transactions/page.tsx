import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getCategories, getTransactions, nameMap } from "@/lib/data";
import { resolveRange, formatDate, isISODate } from "@/lib/dates";
import { summarize } from "@/lib/finance";
import { PAYMENT_METHODS, TXN_TYPES } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Badge, EmptyState, Money, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { DateRangeFilter } from "@/components/date-range-filter";
import { InlineAction } from "@/components/action-form";
import { deleteTransactionAction } from "@/lib/actions/transactions";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Transactions" };

const PAGE_SIZE = 25;
type SP = Record<string, string | undefined>;

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const showAll = sp.preset === "all" || !sp.preset;
  const range = resolveRange(sp.preset, sp.from, sp.to);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const [accounts, categories, { rows, total }] = await Promise.all([
    getAccounts(ctx),
    getCategories(ctx),
    getTransactions(ctx, {
      from: showAll ? undefined : range.from,
      to: showAll ? undefined : range.to,
      type: sp.type,
      categoryId: sp.category,
      accountId: sp.account,
      method: sp.method,
      q: sp.q,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
  ]);
  const catNames = nameMap(categories);
  const acctNames = new Map(accounts.map((a) => [a.account_id, a.name]));
  const pageSummary = summarize(rows);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const keep: SP = { q: sp.q, type: sp.type, category: sp.category, account: sp.account, method: sp.method };
  const pageHref = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...keep, preset: sp.preset, from: sp.from, to: sp.to })) if (v) q.set(k, v);
    q.set("page", String(p));
    return `/transactions?${q.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Transactions"
        description={showAll ? "All transactions" : range.label}
        actions={
          <Button asChild>
            <Link href="/transactions/new"><Plus className="h-4 w-4" /> Add transaction</Link>
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Input name="q" defaultValue={sp.q} placeholder="Search description or notes" className="lg:col-span-2" aria-label="Search" />
          <Select name="type" defaultValue={sp.type ?? ""} aria-label="Type">
            <option value="">All types</option>
            {TXN_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
          <Select name="category" defaultValue={sp.category ?? ""} aria-label="Category">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select name="account" defaultValue={sp.account ?? ""} aria-label="Account">
            <option value="">All accounts</option>
            {accounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
          </Select>
          <Select name="method" defaultValue={sp.method ?? ""} aria-label="Payment method">
            <option value="">Any method</option>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
          <input type="hidden" name="preset" value={sp.preset === "custom" && isISODate(sp.from) ? "custom" : (sp.preset ?? "all")} />
          {sp.preset === "custom" && <><input type="hidden" name="from" value={sp.from} /><input type="hidden" name="to" value={sp.to} /></>}
          <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
            <Button type="submit" variant="navy" size="sm">Filter</Button>
            <Button asChild variant="ghost" size="sm"><Link href="/transactions">Clear</Link></Button>
          </div>
        </form>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <DateRangeFilter basePath="/transactions" range={showAll ? { ...range, preset: "custom" as const } : range} keep={keep} />
          <p className="mt-2 text-xs text-slate-500">
            {showAll ? "Showing all dates. Pick a range to narrow down." : `Showing ${range.from} to ${range.to}.`}{" "}
            {!showAll && <Link className="text-brand-dark hover:underline" href={`/transactions?${new URLSearchParams(Object.entries(keep).filter(([, v]) => v) as [string, string][]).toString()}`}>Show all dates</Link>}
          </p>
        </div>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          title="No transactions found"
          description="Try clearing the filters, or add your first transaction."
          action={<Button asChild><Link href="/transactions/new">Add transaction</Link></Button>}
        />
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Date</Th><Th>Description</Th><Th>Category</Th><Th>Account</Th><Th>Method</Th><Th className="text-right">Amount</Th><Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const locked = Boolean(t.payment_record_id);
                return (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <Td className="whitespace-nowrap text-slate-600">{formatDate(t.occurred_on)}</Td>
                    <Td>
                      <div className="font-medium text-slate-900">{t.description || titleCase(t.type)}</div>
                      <div className="mt-0.5 flex gap-1.5">
                        <Badge tone={t.type === "income" || t.type === "refund" ? "green" : t.type === "expense" ? "red" : "blue"}>{titleCase(t.type)}</Badge>
                        {locked && <Badge>Invoice payment</Badge>}
                      </div>
                    </Td>
                    <Td className="text-slate-600">{t.category_id ? catNames.get(t.category_id) ?? "—" : t.type === "transfer" ? "Transfer" : "Uncategorised"}</Td>
                    <Td className="text-slate-600">
                      {acctNames.get(t.account_id) ?? "—"}
                      {t.to_account_id ? ` → ${acctNames.get(t.to_account_id) ?? "—"}` : ""}
                    </Td>
                    <Td className="text-slate-600">{titleCase(t.payment_method)}</Td>
                    <Td className="text-right font-medium">
                      <Money
                        paise={t.type === "expense" ? -t.amount_paise : t.amount_paise}
                        tone={t.type === "transfer" ? "neutral" : t.type === "expense" ? "expense" : "income"}
                      />
                    </Td>
                    <Td className="text-right">
                      {!locked && (
                        <div className="flex items-center justify-end gap-2">
                          <Button asChild variant="secondary" size="sm"><Link href={`/transactions/${t.id}`}>Edit</Link></Button>
                          {ctx.isOwner && (
                            <InlineAction label="Delete" confirmText="Delete this transaction? This cannot be undone." action={deleteTransactionAction.bind(null, t.id)} />
                          )}
                        </div>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
            <span>
              {total} transaction{total === 1 ? "" : "s"} · this page: in <Money paise={pageSummary.income} tone="income" /> · out <Money paise={pageSummary.expense} tone="expense" />
            </span>
            <span className="flex items-center gap-2">
              {page > 1 && <Button asChild variant="secondary" size="sm"><Link href={pageHref(page - 1)}>Previous</Link></Button>}
              <span>Page {page} of {pages}</span>
              {page < pages && <Button asChild variant="secondary" size="sm"><Link href={pageHref(page + 1)}>Next</Link></Button>}
            </span>
          </div>
        </Card>
      )}
    </>
  );
}
