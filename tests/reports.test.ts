import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { periodReport, pnlReport, cashFlowReport, expenseReport, salesReport } from "@/lib/reports";
import { safeCell, toCSV, toPDF, toXLSX } from "@/lib/export";
import { resolveReportRange } from "@/lib/dates";
import type { Category, Invoice, Txn } from "@/lib/types";

const t = (p: Partial<Txn>): Txn => ({
  id: Math.random().toString(36).slice(2), account_id: "a1", to_account_id: null, category_id: null, type: "expense",
  amount_paise: 0, payment_method: "cash", occurred_on: "2026-12-10", description: null, notes: null,
  customer_id: null, supplier_id: null, invoice_id: null, payment_record_id: null, ...p,
});
const cats: Category[] = [
  { id: "food", name: "Food", kind: "expense", is_inventory: false },
  { id: "rent", name: "Rent", kind: "expense", is_inventory: false },
  { id: "stock", name: "Inventory purchases", kind: "expense", is_inventory: true },
];
const range = { from: "2026-12-01", to: "2026-12-31", label: "December" };

describe("reports", () => {
  const txns = [
    t({ type: "income", amount_paise: 100000, occurred_on: "2026-12-01" }),
    t({ type: "expense", amount_paise: 30000, category_id: "food", occurred_on: "2026-12-01" }),
    t({ type: "expense", amount_paise: 20000, category_id: "rent", occurred_on: "2026-12-09" }),
    t({ type: "refund", amount_paise: 5000, category_id: "food", occurred_on: "2026-12-09" }),
    t({ type: "income", amount_paise: 99999, occurred_on: "2026-11-30" }), // outside range
  ];

  it("daily report groups by day and totals only the range", () => {
    const r = periodReport("daily", txns, range);
    expect(r.rows).toHaveLength(2);
    expect(r.totals).toMatchObject({ income: 100000, expense: 45000, net: 55000, count: 4 });
  });
  it("weekly and monthly reports bucket correctly", () => {
    expect(periodReport("weekly", txns, range).rows).toHaveLength(2); // 1 Dec and 9 Dec are in different weeks
    const m = periodReport("monthly", txns, range);
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0]).toMatchObject({ income: 100000, expense: 45000, net: 55000 });
  });
  it("annual report buckets by year", () => {
    const r = periodReport("annual", txns, { from: "2026-01-01", to: "2026-12-31", label: "2026" });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].period).toBe("2026");
  });
  it("expense breakdown shares add up", () => {
    const r = expenseReport({ range, txns, categories: cats });
    expect(r.rows.map((x) => [x.category, x.amount, x.share])).toEqual([["Food", 25000, 56], ["Rent", 20000, 44]]);
    expect(r.totals?.amount).toBe(45000);
  });
  it("cash flow statement separates invoice receipts from other income", () => {
    const flow = cashFlowReport({
      range,
      categories: cats,
      txns: [
        t({ type: "income", amount_paise: 20000, invoice_id: "i1" }),
        t({ type: "income", amount_paise: 5000 }),
        t({ type: "expense", amount_paise: 8000, category_id: "rent" }),
      ],
    });
    const byLine = Object.fromEntries(flow.rows.map((r) => [r.item, r.amount]));
    expect(byLine["Cash in: payments received from customers"]).toBe(20000);
    expect(byLine["Cash in: other income"]).toBe(5000);
    expect(byLine["Net change in cash"]).toBe(17000);
  });
  it("profit and loss statement shows gross and net profit", () => {
    const invoice: Invoice = { id: "s1", kind: "sale", number: "INV-1", customer_id: null, supplier_id: null, issue_date: "2026-12-05", due_date: null, status: "paid", subtotal_paise: 60000, gst_paise: 3000, total_paise: 63000, paid_paise: 63000, notes: null };
    const r = pnlReport({ range, invoices: [invoice], items: [{ invoice_id: "s1", quantity: 10, unit_cost_paise: 4000 }], txns: [t({ type: "expense", amount_paise: 10000, category_id: "rent", occurred_on: "2026-12-02" })], categories: cats });
    const by = Object.fromEntries(r.rows.map((x) => [x.item, x.amount]));
    expect(by["Gross profit"]).toBe(20000);
    expect(by["Net profit"]).toBe(10000);
  });
  it("sales report excludes void invoices and lists balances", () => {
    const base = { kind: "sale", customer_id: null, supplier_id: null, due_date: null, notes: null, gst_paise: 0 } as const;
    const invoices: Invoice[] = [
      { ...base, id: "1", number: "INV-1", issue_date: "2026-12-02", status: "partial", subtotal_paise: 1000, total_paise: 1000, paid_paise: 400 },
      { ...base, id: "2", number: "INV-2", issue_date: "2026-12-03", status: "void", subtotal_paise: 9999, total_paise: 9999, paid_paise: 0 },
    ];
    const r = salesReport({ range, invoices, customerNames: new Map() });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ number: "INV-1", balance: 600, customer: "Walk-in" });
  });
  it("resolves financial-year and calendar-year ranges", () => {
    expect(resolveReportRange("fy", undefined, undefined, "2026-12-21")).toMatchObject({ from: "2026-04-01", to: "2027-03-31" });
    expect(resolveReportRange("fy", undefined, undefined, "2026-02-01")).toMatchObject({ from: "2025-04-01", to: "2026-03-31" });
    expect(resolveReportRange("year", undefined, undefined, "2026-12-21")).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
  });
});

describe("exports", () => {
  const report = expenseReport({
    range,
    categories: [...cats, { id: "evil", name: '=HYPERLINK("http://evil.test")', kind: "expense", is_inventory: false }],
    txns: [
      t({ type: "expense", amount_paise: 12345, category_id: "food" }),
      t({ type: "expense", amount_paise: 5, category_id: "evil" }),
    ],
  });

  it("neutralises spreadsheet formula injection", () => {
    expect(safeCell("=1+1")).toBe("'=1+1");
    expect(safeCell("+cmd")).toBe("'+cmd");
    expect(safeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(safeCell("Food")).toBe("Food");
    const csv = toCSV(report);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).not.toMatch(/,=HYPERLINK|^=HYPERLINK/m);
  });
  it("writes exact money values in CSV (no floats)", () => {
    const csv = toCSV(report);
    expect(csv).toContain("Food,123.45,100%");
    expect(csv).toContain(",0.05,0%");
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });
  it("produces a valid Excel workbook with numeric money cells", async () => {
    const buf = await toXLSX(report);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const values: unknown[] = [];
    ws.eachRow((row) => values.push(row.getCell(2).value));
    expect(values).toContain(123.45);
    const labels: unknown[] = [];
    ws.eachRow((row) => labels.push(row.getCell(1).value));
    expect(labels).toContain("'=HYPERLINK(\"http://evil.test\")");
  });
  it("produces a real PDF", async () => {
    const pdf = await toPDF(report, "Test Shop");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
