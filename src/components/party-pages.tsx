import Link from "next/link";
import { notFound } from "next/navigation";
import type { AppContext } from "@/lib/auth/context";
import { getAccounts, getInvoices, getParties, getProducts, nameMap } from "@/lib/data";
import { formatDate, todayISO } from "@/lib/dates";
import { outstandingByParty, outstandingOf } from "@/lib/finance";
import { formatINR, sumPaise } from "@/lib/money";
import type { Party, Txn } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Alert, EmptyState, Money, PageHeader, Panel, StatCard, Table, Td, Th } from "@/components/ui/misc";
import { ActionForm, InlineAction } from "@/components/action-form";
import { InvoiceTable } from "@/components/invoice-table";
import { InvoiceForm } from "@/components/invoice-form";
import { createInvoiceAction, createPartyAction, deletePartyAction, updatePartyAction } from "@/lib/actions/ops";
import { titleCase } from "@/lib/utils";

type Kind = "customer" | "supplier";
const table = (k: Kind) => (k === "customer" ? "customers" : "suppliers");
const path = (k: Kind) => (k === "customer" ? "/customers" : "/suppliers");

function PartyFields({ p }: { p?: Party }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name"><Input name="name" required maxLength={120} defaultValue={p?.name} /></Field>
      <Field label="Phone"><Input name="phone" type="tel" maxLength={20} defaultValue={p?.phone ?? ""} /></Field>
      <Field label="Email"><Input name="email" type="email" defaultValue={p?.email ?? ""} /></Field>
      <Field label="GSTIN (optional)"><Input name="gstin" maxLength={20} defaultValue={p?.gstin ?? ""} /></Field>
      <Field label="Address" className="sm:col-span-2"><Input name="address" maxLength={300} defaultValue={p?.address ?? ""} /></Field>
      <Field label="Notes" className="sm:col-span-2"><Textarea name="notes" maxLength={500} defaultValue={p?.notes ?? ""} /></Field>
    </div>
  );
}

function NotBusiness({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Alert tone="amber">This page belongs to a business workspace. Pick a business in the sidebar, or create one in Settings.</Alert>
    </>
  );
}

export async function PartyListPage({ ctx, kind }: { ctx: AppContext; kind: Kind }) {
  const label = kind === "customer" ? "Customers" : "Suppliers";
  if (ctx.business.type !== "business") return <NotBusiness title={label} />;
  const today = todayISO();
  const saleKind = kind === "customer" ? "sale" : "purchase";
  const [parties, invoices, products, accounts] = await Promise.all([
    getParties(ctx, table(kind)),
    getInvoices(ctx, { kind: saleKind }),
    kind === "supplier" ? getProducts(ctx) : Promise.resolve([]),
    kind === "supplier" ? getAccounts(ctx) : Promise.resolve([]),
  ]);
  const owed = outstandingByParty(invoices, saleKind);
  const live = invoices.filter((i) => i.status !== "void");
  const totalBy = (id: string) => sumPaise(live.filter((i) => (kind === "customer" ? i.customer_id : i.supplier_id) === id).map((i) => i.total_paise));
  const totalOwed = sumPaise([...owed.values()]);

  return (
    <>
      <PageHeader title={label} description={kind === "customer" ? "People who buy from you, and what they still owe." : "Who you buy from, your bills and what you still owe."} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={kind === "customer" ? "Total customers" : "Total suppliers"} value={String(parties.length)} />
        <StatCard label={kind === "customer" ? "Customers owe you" : "You owe suppliers"} value={formatINR(totalOwed)} tone={totalOwed > 0 ? "negative" : "neutral"} />
        <StatCard label={kind === "customer" ? "Lifetime sales" : "Lifetime purchases"} value={formatINR(sumPaise(live.map((i) => i.total_paise)))} />
      </div>

      <div className="mb-6 space-y-4">
        {kind === "supplier" && (
          <Panel title="Record a supplier bill">
            {parties.length === 0 ? (
              <p className="text-sm text-slate-500">Add a supplier first, then record bills against them.</p>
            ) : (
              <InvoiceForm
                kind="purchase"
                action={createInvoiceAction.bind(null, "purchase")}
                products={products.filter((p) => p.is_active)}
                parties={parties.map((p) => ({ id: p.id, name: p.name }))}
                accounts={accounts.filter((a) => !a.is_archived).map((a) => ({ id: a.account_id, name: a.name }))}
                today={today}
              />
            )}
          </Panel>
        )}
        <Panel title={kind === "customer" ? "Add a customer" : "Add a supplier"} defaultOpen={parties.length === 0}>
          <ActionForm action={createPartyAction.bind(null, table(kind))} submitLabel={kind === "customer" ? "Add customer" : "Add supplier"}>
            <PartyFields />
          </ActionForm>
        </Panel>
      </div>

      {parties.length === 0 ? (
        <EmptyState title={`No ${label.toLowerCase()} yet`} description="Add one above to start tracking balances." />
      ) : (
        <Card>
          <Table>
            <thead><tr><Th>Name</Th><Th>Phone</Th><Th className="text-right">{kind === "customer" ? "Total purchases" : "Total bought"}</Th><Th className="text-right">{kind === "customer" ? "Pending" : "You owe"}</Th><Th className="text-right"> </Th></tr></thead>
            <tbody>
              {parties.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <Td className="font-medium"><Link className="text-navy-700 hover:underline" href={`${path(kind)}/${p.id}`}>{p.name}</Link></Td>
                  <Td className="text-slate-600">{p.phone ?? "—"}</Td>
                  <Td className="text-right"><Money paise={totalBy(p.id)} tone="neutral" /></Td>
                  <Td className="text-right"><Money paise={owed.get(p.id) ?? 0} tone={(owed.get(p.id) ?? 0) > 0 ? "expense" : "neutral"} /></Td>
                  <Td className="text-right"><Button asChild variant="secondary" size="sm"><Link href={`${path(kind)}/${p.id}`}>Open</Link></Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </>
  );
}

export async function PartyDetailPage({ ctx, kind, id }: { ctx: AppContext; kind: Kind; id: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tbl = table(kind);
  const { data } = await ctx.supabase
    .from(tbl)
    .select("id, name, phone, email, address, gstin, notes")
    .eq("id", id)
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (!data) notFound();
  const party = data as Party;
  const saleKind = kind === "customer" ? "sale" : "purchase";
  const col = kind === "customer" ? "customer_id" : "supplier_id";

  const [allInvoices, txRes] = await Promise.all([
    getInvoices(ctx, { kind: saleKind }),
    ctx.supabase
      .from("transactions")
      .select("id, type, amount_paise, occurred_on, description, payment_method")
      .eq("business_id", ctx.business.id)
      .eq(col, id)
      .order("occurred_on", { ascending: false })
      .limit(50),
  ]);
  const invoices = allInvoices.filter((i) => (kind === "customer" ? i.customer_id : i.supplier_id) === id);
  const live = invoices.filter((i) => i.status !== "void");
  const total = sumPaise(live.map((i) => i.total_paise));
  const paid = sumPaise(live.map((i) => i.paid_paise));
  const pending = sumPaise(live.map(outstandingOf));
  const txns = ((txRes.data ?? []) as unknown as Pick<Txn, "id" | "type" | "amount_paise" | "occurred_on" | "description" | "payment_method">[]);

  return (
    <>
      <PageHeader
        title={party.name}
        description={[party.phone, party.email].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            <Button asChild variant="secondary"><Link href={path(kind)}>Back</Link></Button>
            {ctx.isOwner && <InlineAction label="Delete" size="md" confirmText={`Delete ${party.name}? This only works if they have no invoices.`} action={deletePartyAction.bind(null, tbl, id)} />}
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={kind === "customer" ? "Total purchases" : "Total bought"} value={formatINR(total)} />
        <StatCard label={kind === "customer" ? "Paid so far" : "Paid so far"} value={formatINR(paid)} tone="positive" />
        <StatCard label={kind === "customer" ? "Pending payment" : "You still owe"} value={formatINR(pending)} tone={pending > 0 ? "negative" : "neutral"} />
      </div>

      <h2 className="mb-3 text-lg font-semibold">{kind === "customer" ? "Invoices" : "Bills"}</h2>
      {invoices.length === 0 ? (
        <EmptyState title="Nothing here yet" description={kind === "customer" ? "Sales to this customer will appear here." : "Bills from this supplier will appear here."} />
      ) : (
        <Card><InvoiceTable invoices={invoices} partyNames={nameMap([party])} today={todayISO()} showParty={false} /></Card>
      )}

      <h2 className="mb-3 mt-8 text-lg font-semibold">Payment history</h2>
      <Card>
        <CardBody className="pt-3">
          {txns.length === 0 ? (
            <p className="text-sm text-slate-500">No payments recorded.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {txns.map((t) => (
                <li key={t.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span>
                    <span className="font-medium text-slate-900">{t.description ?? titleCase(t.type)}</span>
                    <span className="block text-xs text-slate-500">{formatDate(t.occurred_on)} · {titleCase(t.payment_method)}</span>
                  </span>
                  <Money paise={Number(t.amount_paise)} tone={kind === "customer" ? "income" : "expense"} className="font-semibold" />
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <div className="mt-8">
        <Card>
          <CardHeader title="Contact details" />
          <CardBody>
            <ActionForm action={updatePartyAction.bind(null, tbl, id)} submitLabel="Save changes" resetOnSuccess={false}>
              <PartyFields p={party} />
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
