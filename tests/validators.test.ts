import { describe, it, expect } from "vitest";
import { registerSchema, transactionSchema, invoiceSchema, resetSchema, budgetSchema, productSchema } from "@/lib/validators";
import { parseForm } from "@/lib/actions/result";

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const txn = (o: Record<string, string> = {}) =>
  fd({ type: "expense", amount: "250.50", account_id: UUID_A, payment_method: "upi", occurred_on: "2026-12-20", ...o });

describe("server-side validation", () => {
  it("accepts a valid transaction and converts the amount to paise", () => {
    const r = parseForm(transactionSchema, txn({ description: "  Tea  ", category_id: UUID_B }));
    expect(r).toMatchObject({ data: { amount: 25050, description: "Tea", category_id: UUID_B, to_account_id: null } });
  });
  it("rejects bad amounts, dates and ids", () => {
    const badCases: Record<string, string>[] = [{ amount: "0" },{ amount: "-5" }, { amount: "12.345" }, { amount: "abc" }, { occurred_on: "2026-02-31" }, { account_id: "not-a-uuid" }, { payment_method: "bitcoin" }, { type: "gift" }];
    for (const bad of badCases) {
      expect("error" in parseForm(transactionSchema, txn(bad)), JSON.stringify(bad)).toBe(true);
    }
  });
  it("requires a different target account for transfers and drops the category", () => {
    expect("error" in parseForm(transactionSchema, txn({ type: "transfer" }))).toBe(true);
    expect("error" in parseForm(transactionSchema, txn({ type: "transfer", to_account_id: UUID_A }))).toBe(true);
    const ok = parseForm(transactionSchema, txn({ type: "transfer", to_account_id: UUID_B, category_id: UUID_A }));
    expect(ok).toMatchObject({ data: { to_account_id: UUID_B, category_id: null } });
  });
  it("strips control characters from text", () => {
    const r = parseForm(transactionSchema, txn({ description: "Hello\u0000\u0007 World" }));
    expect(r).toMatchObject({ data: { description: "Hello World" } });
  });
  it("enforces length limits", () => {
    expect("error" in parseForm(transactionSchema, txn({ description: "x".repeat(201) }))).toBe(true);
  });
  it("validates registration and password reset", () => {
    expect("error" in parseForm(registerSchema, fd({ full_name: "A", email: "bad", password: "longenough" }))).toBe(true);
    expect("error" in parseForm(registerSchema, fd({ full_name: "A", email: "a@b.com", password: "short" }))).toBe(true);
    expect(parseForm(registerSchema, fd({ full_name: "A", email: " A@B.com ", password: "longenough" }))).toMatchObject({ data: { email: "a@b.com" } });
    expect("error" in parseForm(resetSchema, fd({ password: "longenough", confirm: "different1" }))).toBe(true);
  });
  it("validates invoices, budgets and products", () => {
    expect(parseForm(invoiceSchema, fd({ issue_date: "2026-12-01", paid: "100.5", items: "[]" }))).toMatchObject({ data: { paid: 10050 } });
    expect("error" in parseForm(invoiceSchema, fd({ issue_date: "2026-12-01", items: "{not json" }))).toBe(true);
    expect("error" in parseForm(budgetSchema, fd({ category_id: UUID_A, month: "2026-12-15", limit: "5000" }))).toBe(true);
    expect(parseForm(budgetSchema, fd({ category_id: UUID_A, month: "2026-12-01", limit: "5000" }))).toMatchObject({ data: { limit: 500000, alert_pct: 80 } });
    expect(parseForm(productSchema, fd({ name: "Rice", purchase_price: "40", selling_price: "60", gst_rate: "5" }))).toMatchObject({ data: { purchase_price: 4000, selling_price: 6000, gst_rate: 5, unit: "pcs" } });
    expect("error" in parseForm(productSchema, fd({ name: "Rice", gst_rate: "150" }))).toBe(true);
  });
});
