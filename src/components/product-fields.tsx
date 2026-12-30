import { Field, Input } from "@/components/ui/form";
import { paiseToInput } from "@/lib/money";
import type { Product } from "@/lib/types";

export function ProductFields({ p }: { p?: Product }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Product / service name"><Input name="name" required maxLength={120} defaultValue={p?.name} placeholder="Basmati rice 1 kg" /></Field>
      <Field label="SKU / code (optional)"><Input name="sku" maxLength={40} defaultValue={p?.sku ?? ""} /></Field>
      <Field label="Unit"><Input name="unit" maxLength={15} defaultValue={p?.unit ?? "pcs"} placeholder="pcs, kg, litre" /></Field>
      <Field label="Purchase price (₹)" hint="What you pay per unit"><Input name="purchase_price" inputMode="decimal" defaultValue={p ? paiseToInput(p.purchase_price_paise) : ""} placeholder="0" /></Field>
      <Field label="Selling price (₹)"><Input name="selling_price" inputMode="decimal" defaultValue={p ? paiseToInput(p.selling_price_paise) : ""} placeholder="0" /></Field>
      <Field label="GST rate (%)"><Input name="gst_rate" inputMode="decimal" defaultValue={p ? String(p.gst_rate) : "0"} placeholder="0, 5, 12, 18" /></Field>
      <Field label="Low-stock alert at" hint="Alert when stock falls to this level"><Input name="low_stock_threshold" inputMode="decimal" defaultValue={p ? String(p.low_stock_threshold) : "5"} /></Field>
      {!p && <Field label="Opening stock"><Input name="opening_stock" inputMode="decimal" defaultValue="0" /></Field>}
      {!p && (
        <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" name="is_service" className="h-4 w-4 rounded border-slate-300" /> This is a service (no stock)
        </label>
      )}
    </div>
  );
}
