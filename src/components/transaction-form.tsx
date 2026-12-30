"use client";

import * as React from "react";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PAYMENT_METHODS, TXN_TYPES, type Category, type TxnType } from "@/lib/types";
import type { ActionResult } from "@/lib/actions/result";

interface Props {
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  accounts: { id: string; name: string }[];
  categories: Category[];
  today: string;
  initial?: {
    type: TxnType;
    amount: string;
    account_id: string;
    to_account_id: string | null;
    category_id: string | null;
    payment_method: string;
    occurred_on: string;
    description: string | null;
    notes: string | null;
  };
  submitLabel?: string;
  allowStay?: boolean;
}

export function TransactionForm({ action, accounts, categories, today, initial, submitLabel = "Save transaction", allowStay = false }: Props) {
  const [type, setType] = React.useState<TxnType>(initial?.type ?? "expense");
  const isTransfer = type === "transfer";
  const catKind = type === "income" ? "income" : "expense";
  const cats = categories.filter((c) => c.kind === catKind);

  return (
    <ActionForm action={action} submitLabel={submitLabel} resetOnSuccess={!initial} className="space-y-5">
      <div role="radiogroup" aria-label="Transaction type" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TXN_TYPES.map((t) => (
          <label
            key={t.value}
            className={
              "cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm font-medium transition-colors " +
              (type === t.value
                ? t.value === "income" || t.value === "refund"
                  ? "border-brand bg-brand-soft text-green-800"
                  : t.value === "expense"
                    ? "border-danger bg-danger-soft text-red-800"
                    : "border-navy-600 bg-slate-100 text-navy-800"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")
            }
          >
            <input type="radio" name="type" value={t.value} checked={type === t.value} onChange={() => setType(t.value)} className="sr-only" />
            {t.label}
          </label>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (₹)">
          <Input name="amount" inputMode="decimal" required placeholder="0.00" defaultValue={initial?.amount} autoFocus={!initial} />
        </Field>
        <Field label="Date">
          <Input name="occurred_on" type="date" required defaultValue={initial?.occurred_on ?? today} max="2100-12-31" />
        </Field>
        <Field label={isTransfer ? "From account" : "Account"}>
          <Select name="account_id" required defaultValue={initial?.account_id ?? accounts[0]?.id}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
        </Field>
        {isTransfer ? (
          <Field label="To account">
            <Select name="to_account_id" required defaultValue={initial?.to_account_id ?? accounts[1]?.id ?? ""}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Category">
            <Select name="category_id" defaultValue={initial?.category_id ?? ""}>
              <option value="">Uncategorised</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Payment method">
          <Select name="payment_method" defaultValue={initial?.payment_method ?? "upi"}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Description">
          <Input name="description" maxLength={200} placeholder="e.g. Vegetables from market" defaultValue={initial?.description ?? ""} />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <Textarea name="notes" maxLength={1000} defaultValue={initial?.notes ?? ""} />
      </Field>
      {allowStay && (
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" name="stay" value="1" className="h-4 w-4 rounded border-slate-300 text-brand" />
          Add another after saving
        </label>
      )}
    </ActionForm>
  );
}
