"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { formatINR, invoiceTotals, paiseToInput, toPaise } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/types";
import type { ActionResult } from "@/lib/actions/result";

interface ProductOpt {
  id: string;
  name: string;
  unit: string;
  is_service: boolean;
  stock_qty: number;
  selling_price_paise: number;
  purchase_price_paise: number;
  gst_rate: number;
}
interface Row {
  key: number;
  product_id: string;
  description: string;
  quantity: string;
  unit_price: string;
  gst_rate: string;
}

export function InvoiceForm({
  kind,
  action,
  products,
  parties,
  accounts,
  today,
}: {
  kind: "sale" | "purchase";
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  products: ProductOpt[];
  parties: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
  today: string;
}) {
  const nextKey = React.useRef(2);
  const blank = (key: number): Row => ({ key, product_id: "", description: "", quantity: "1", unit_price: "", gst_rate: "" });
  const [rows, setRows] = React.useState<Row[]>([blank(1)]);
  const [paid, setPaid] = React.useState("");
  const isSale = kind === "sale";

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const pickProduct = (key: number, id: string) => {
    const p = products.find((x) => x.id === id);
    update(key, {
      product_id: id,
      description: "",
      unit_price: p ? paiseToInput(isSale ? p.selling_price_paise : p.purchase_price_paise) : "",
      gst_rate: p ? String(p.gst_rate) : "",
    });
  };

  // Live totals use the same integer maths as the database function
  const lines = rows.flatMap((r) => {
    try {
      if (!/^\d+(\.\d{1,3})?$/.test(r.quantity) || r.unit_price.trim() === "") return [];
      return [{ quantity: r.quantity, unitPricePaise: toPaise(r.unit_price), gstRate: r.gst_rate.trim() === "" ? 0 : r.gst_rate }];
    } catch {
      return [];
    }
  });
  let totals = { subtotalPaise: 0, gstPaise: 0, totalPaise: 0 };
  try {
    totals = invoiceTotals(lines);
  } catch {
    /* ignore while typing */
  }
  let paidPaise = 0;
  try {
    paidPaise = paid.trim() === "" ? 0 : toPaise(paid);
  } catch {
    paidPaise = 0;
  }

  const itemsJson = JSON.stringify(
    rows.map((r) => ({
      product_id: r.product_id || null,
      description: r.description,
      quantity: r.quantity,
      unit_price: r.unit_price,
      gst_rate: r.gst_rate,
    })),
  );

  return (
    <ActionForm
      action={async (prev, fd) => {
        const res = await action(prev, fd);
        if (res.ok) {
          setRows([blank(nextKey.current++)]);
          setPaid("");
        }
        return res;
      }}
      submitLabel={isSale ? "Record sale" : "Record bill"}
      className="space-y-5"
    >
      <input type="hidden" name="items" value={itemsJson} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={isSale ? "Customer (optional)" : "Supplier"}>
          <Select name="party_id" required={!isSale} defaultValue="">
            <option value="">{isSale ? "Walk-in customer" : "Choose supplier"}</option>
            {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Date"><Input name="issue_date" type="date" required defaultValue={today} /></Field>
        <Field label="Payment due (optional)"><Input name="due_date" type="date" /></Field>
      </div>

      <div>
        <p className="mb-2 text-[13px] font-medium text-slate-700">Items</p>
        <div className="space-y-3">
          {rows.map((r, idx) => {
            const p = products.find((x) => x.id === r.product_id);
            return (
              <div key={r.key} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <Select aria-label={`Item ${idx + 1} product`} value={r.product_id} onChange={(e) => pickProduct(r.key, e.target.value)}>
                    <option value="">Custom item…</option>
                    {products.map((x) => (
                      <option key={x.id} value={x.id} disabled={isSale && !x.is_service && x.stock_qty <= 0}>
                        {x.name}{!x.is_service ? ` (${x.stock_qty} ${x.unit})` : ""}
                      </option>
                    ))}
                  </Select>
                  {!p && (
                    <Input className="mt-2" aria-label={`Item ${idx + 1} description`} placeholder="Description" maxLength={200} value={r.description} onChange={(e) => update(r.key, { description: e.target.value })} />
                  )}
                </div>
                <div className="sm:col-span-2">
                  <Input aria-label={`Item ${idx + 1} quantity`} inputMode="decimal" placeholder="Qty" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} />
                </div>
                <div className="sm:col-span-3">
                  <Input aria-label={`Item ${idx + 1} unit price`} inputMode="decimal" placeholder="Price (₹)" value={r.unit_price} onChange={(e) => update(r.key, { unit_price: e.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Input aria-label={`Item ${idx + 1} GST %`} inputMode="decimal" placeholder="GST %" value={r.gst_rate} onChange={(e) => update(r.key, { gst_rate: e.target.value })} />
                </div>
                <div className="flex items-start justify-end sm:col-span-1">
                  <Button type="button" variant="ghost" size="sm" aria-label={`Remove item ${idx + 1}`} disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
        <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => setRows((rs) => [...rs, blank(nextKey.current++)])}>
          <Plus className="h-4 w-4" /> Add item
        </Button>
      </div>

      <div className="ml-auto max-w-xs space-y-1 rounded-xl bg-slate-50 p-4 text-sm">
        <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span className="num">{formatINR(totals.subtotalPaise)}</span></div>
        <div className="flex justify-between"><span className="text-slate-600">GST</span><span className="num">{formatINR(totals.gstPaise)}</span></div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold"><span>Total</span><span className="num">{formatINR(totals.totalPaise)}</span></div>
        <div className="flex justify-between text-slate-600"><span>{isSale ? "Balance due" : "Balance to pay"}</span><span className="num">{formatINR(Math.max(0, totals.totalPaise - paidPaise))}</span></div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={isSale ? "Received now (₹)" : "Paid now (₹)"} hint="Leave empty if nothing was paid yet.">
          <Input name="paid" inputMode="decimal" placeholder="0" value={paid} onChange={(e) => setPaid(e.target.value)} />
        </Field>
        <Field label="Payment method">
          <Select name="payment_method" defaultValue="cash">{PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
        </Field>
        <Field label="Account">
          <Select name="account_id" defaultValue={accounts[0]?.id}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        </Field>
      </div>
      {paidPaise > totals.totalPaise && totals.totalPaise > 0 && <p className="text-sm text-danger">The amount paid is more than the total.</p>}
      <Field label="Notes (optional)"><Textarea name="notes" maxLength={500} /></Field>
    </ActionForm>
  );
}
