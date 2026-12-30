import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getInvoiceItems, getParties } from "@/lib/data";
import { formatDate, todayISO } from "@/lib/dates";
import { outstandingOf } from "@/lib/finance";
import { paiseToInput } from "@/lib/money";
import { PAYMENT_METHODS, type Invoice } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Money, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { ActionForm, InlineAction } from "@/components/action-form";
import { StatusBadge } from "@/components/invoice-table";
import { deletePaymentAction, recordPaymentAction, voidInvoiceAction } from "@/lib/actions/ops";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Invoice" };

interface PaymentRow { id: string; amount_paise: number; method: string; paid_on: string; note: string | null }

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireContext();

  const { data } = await ctx.supabase
    .from("invoices")
    .select("id, kind, number, customer_id, supplier_id, issue_date, due_date, status, subtotal_paise, gst_paise, total_paise, paid_paise, notes")
    .eq("id", id)
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (!data) notFound();
  const inv = data as unknown as Invoice;

  const [items, accounts, parties, payRes] = await Promise.all([
    getInvoiceItems(ctx, [inv.id]),
    getAccounts(ctx),
    getParties(ctx, inv.kind === "sale" ? "customers" : "suppliers"),
    ctx.supabase.from("payment_records").select("id, amount_paise, method, paid_on, note").eq("invoice_id", inv.id).order("paid_on"),
  ]);
  const payments = ((payRes.data ?? []) as unknown as PaymentRow[]).map((p) => ({ ...p, amount_paise: Number(p.amount_paise) }));
  const partyId = inv.kind === "sale" ? inv.customer_id : inv.supplier_id;
  const party = parties.find((p) => p.id === partyId);
  const outstanding = outstandingOf(inv);
  const isSale = inv.kind === "sale";

  return (
    <>
      <PageHeader
        title={`${isSale ? "Invoice" : "Supplier bill"} ${inv.number}`}
        description={`${formatDate(inv.issue_date)}${inv.due_date ? ` · due ${formatDate(inv.due_date)}` : ""}`}
        actions={
          <>
            <StatusBadge status={inv.status} />
            <Button asChild variant="secondary"><Link href={isSale ? "/sales" : "/suppliers"}>Back</Link></Button>
            {ctx.isOwner && inv.status !== "void" && inv.paid_paise === 0 && (
              <InlineAction label="Void" size="md" confirmText="Void this invoice? Stock will be restored." action={voidInvoiceAction.bind(null, inv.id)} />
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title={isSale ? "Billed to" : "Supplier"} description={party ? undefined : isSale ? "Walk-in customer" : "—"} />
            <CardBody className="pt-3 text-sm text-slate-700">
              {party && (
                <>
                  <p className="font-medium text-slate-900">
                    <Link className="hover:underline" href={`/${isSale ? "customers" : "suppliers"}/${party.id}`}>{party.name}</Link>
                  </p>
                  {party.phone && <p>{party.phone}</p>}
                  {party.gstin && <p>GSTIN {party.gstin}</p>}
                </>
              )}
              {inv.notes && <p className="mt-2 text-slate-500">{inv.notes}</p>}
            </CardBody>
          </Card>
          <Card>
            <Table>
              <thead><tr><Th>Item</Th><Th className="text-right">Qty</Th><Th className="text-right">Price</Th><Th className="text-right">GST</Th><Th className="text-right">Amount</Th></tr></thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <Td className="font-medium">{it.description}</Td>
                    <Td className="num text-right">{it.quantity}</Td>
                    <Td className="text-right"><Money paise={it.unit_price_paise} tone="neutral" /></Td>
                    <Td className="num text-right text-slate-600">{it.gst_rate}%</Td>
                    <Td className="text-right"><Money paise={it.line_subtotal_paise + it.line_gst_paise} tone="neutral" /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="ml-auto max-w-xs space-y-1 p-5 text-sm">
              <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><Money paise={inv.subtotal_paise} tone="neutral" /></div>
              <div className="flex justify-between"><span className="text-slate-600">GST</span><Money paise={inv.gst_paise} tone="neutral" /></div>
              <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold"><span>Total</span><Money paise={inv.total_paise} tone="neutral" /></div>
              <div className="flex justify-between"><span className="text-slate-600">{isSale ? "Received" : "Paid"}</span><Money paise={inv.paid_paise} tone="income" /></div>
              <div className="flex justify-between font-semibold"><span>Balance</span><Money paise={outstanding} tone={outstanding > 0 ? "expense" : "neutral"} /></div>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          {inv.status !== "void" && outstanding > 0 && (
            <Card>
              <CardHeader title={isSale ? "Record payment received" : "Record payment made"} />
              <CardBody>
                <ActionForm action={recordPaymentAction} submitLabel="Record payment" className="space-y-4">
                  <input type="hidden" name="invoice_id" value={inv.id} />
                  <Field label="Amount (₹)" hint={`Balance ${paiseToInput(outstanding)}`}>
                    <Input name="amount" inputMode="decimal" required defaultValue={paiseToInput(outstanding)} />
                  </Field>
                  <Field label="Date"><Input name="paid_on" type="date" required defaultValue={todayISO()} /></Field>
                  <Field label="Method">
                    <Select name="payment_method" defaultValue="upi">{PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
                  </Field>
                  <Field label="Account">
                    <Select name="account_id" required>{accounts.filter((a) => !a.is_archived).map((a) => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}</Select>
                  </Field>
                  <Field label="Note (optional)"><Input name="note" maxLength={200} /></Field>
                </ActionForm>
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Payments" />
            <CardBody className="pt-3">
              {payments.length === 0 ? (
                <p className="text-sm text-slate-500">No payments yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                      <div>
                        <Money paise={p.amount_paise} tone="income" className="font-semibold" />
                        <p className="text-xs text-slate-500">{formatDate(p.paid_on)} · {titleCase(p.method)}{p.note ? ` · ${p.note}` : ""}</p>
                      </div>
                      {ctx.isOwner && <InlineAction label="Delete" confirmText="Delete this payment? The invoice balance will go back up." action={deletePaymentAction.bind(null, p.id)} />}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
