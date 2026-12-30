import { describe, it, expect } from "vitest";
import {
  summarize, expenseByCategory, monthlySeries, budgetState, budgetStatuses, goalProgress, monthlyNeeded,
  forecastNextMonthSavings, unusualSpending, totalOutstanding, outstandingByParty, lowStock, stockValue,
  profitAndLoss, accountBalance, overdue,
} from "@/lib/finance";
import type { Category, Invoice, Txn, Budget } from "@/lib/types";

const t = (p: Partial<Txn>): Txn => ({
  id: Math.random().toString(36).slice(2), account_id: "a1", to_account_id: null, category_id: null,
  type: "expense", amount_paise: 0, payment_method: "cash", occurred_on: "2026-12-10",
  description: null, notes: null, customer_id: null, supplier_id: null, invoice_id: null, payment_record_id: null, ...p,
});
const inv = (p: Partial<Invoice>): Invoice => ({
  id: Math.random().toString(36).slice(2), kind: "sale", number: "INV-1", customer_id: null, supplier_id: null,
  issue_date: "2026-12-10", due_date: null, status: "unpaid", subtotal_paise: 0, gst_paise: 0, total_paise: 0,
  paid_paise: 0, notes: null, ...p,
});
const cats: Category[] = [
  { id: "food", name: "Food", kind: "expense", is_inventory: false },
  { id: "rent", name: "Rent", kind: "expense", is_inventory: false },
  { id: "stock", name: "Inventory purchases", kind: "expense", is_inventory: true },
  { id: "sales", name: "Sales", kind: "income", is_inventory: false },
];

describe("income and expense calculations", () => {
  it("separates income, expense, refunds and ignores transfers", () => {
    const s = summarize([
      t({ type: "income", amount_paise: 100000 }),
      t({ type: "expense", amount_paise: 30000 }),
      t({ type: "refund", amount_paise: 5000 }),
      t({ type: "transfer", amount_paise: 999999, to_account_id: "a2" }),
    ]);
    expect(s).toEqual({ income: 100000, expense: 25000, refunds: 5000, net: 75000 });
  });
  it("returns zeros for no data", () => {
    expect(summarize([])).toEqual({ income: 0, expense: 0, refunds: 0, net: 0 });
  });
  it("groups spending by category, net of refunds, highest first", () => {
    const out = expenseByCategory(
      [
        t({ category_id: "food", amount_paise: 8000 }),
        t({ category_id: "rent", amount_paise: 20000 }),
        t({ category_id: "food", type: "refund", amount_paise: 3000 }),
        t({ type: "income", amount_paise: 1 }),
      ],
      cats,
    );
    expect(out.map((c) => [c.name, c.total])).toEqual([["Rent", 20000], ["Food", 5000]]);
  });
  it("builds a zero-filled monthly series", () => {
    const pts = monthlySeries(
      [
        t({ type: "income", amount_paise: 50000, occurred_on: "2026-12-02" }),
        t({ type: "expense", amount_paise: 20000, occurred_on: "2026-12-03" }),
        t({ type: "expense", amount_paise: 10000, occurred_on: "2026-10-03" }),
      ],
      3,
      "2026-12-21",
    );
    expect(pts.map((p) => p.month)).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"]);
    expect(pts.map((p) => p.net)).toEqual([-10000, 0, 30000]);
  });
  it("computes balances with transfers", () => {
    const txns = [
      t({ type: "income", amount_paise: 1000 }),
      t({ type: "expense", amount_paise: 300 }),
      t({ type: "transfer", amount_paise: 200, to_account_id: "a2" }),
    ];
    expect(accountBalance("a1", 100, txns)).toBe(100 + 1000 - 300 - 200);
    expect(accountBalance("a2", 0, txns)).toBe(200);
  });
});

describe("budgets and savings", () => {
  it("flags warning at the alert threshold and exceeded above the limit", () => {
    expect(budgetState(7999, 10000, 80)).toBe("ok");
    expect(budgetState(8000, 10000, 80)).toBe("warning");
    expect(budgetState(10000, 10000, 80)).toBe("warning");
    expect(budgetState(10001, 10000, 80)).toBe("exceeded");
  });
  it("computes spent vs limit per category for the month", () => {
    const budgets: Budget[] = [{ id: "b1", category_id: "food", month: "2026-12-01", limit_paise: 10000, alert_pct: 80 }];
    const [s] = budgetStatuses(
      budgets,
      [
        t({ category_id: "food", amount_paise: 9000, occurred_on: "2026-12-05" }),
        t({ category_id: "food", amount_paise: 4000, occurred_on: "2026-11-30" }), // other month
        t({ category_id: "rent", amount_paise: 99999, occurred_on: "2026-12-05" }), // other category
      ],
      "2026-12-15",
    );
    expect(s).toMatchObject({ spent: 9000, remaining: 1000, pct: 90, state: "warning" });
  });
  it("tracks savings goal progress and the monthly amount needed", () => {
    expect(goalProgress({ target_paise: 100000, saved_paise: 25000 })).toEqual({ pct: 25, remaining: 75000, done: false });
    expect(goalProgress({ target_paise: 100000, saved_paise: 150000 }).pct).toBe(100);
    expect(monthlyNeeded(75000, "2027-03-15", "2026-12-21")).toBe(25000);
    expect(monthlyNeeded(0, "2027-03-15", "2026-12-21")).toBeNull();
  });
  it("forecasts next-month savings only from complete months", () => {
    const pts = monthlySeries(
      [
        t({ type: "income", amount_paise: 100000, occurred_on: "2026-10-01" }),
        t({ type: "expense", amount_paise: 40000, occurred_on: "2026-10-02" }),
        t({ type: "income", amount_paise: 100000, occurred_on: "2026-11-01" }),
        t({ type: "expense", amount_paise: 60000, occurred_on: "2026-11-02" }),
        t({ type: "expense", amount_paise: 999999, occurred_on: "2026-12-02" }), // current partial month ignored
      ],
      3,
      "2026-12-21",
    );
    expect(forecastNextMonthSavings(pts)).toBe(50000);
    expect(forecastNextMonthSavings(monthlySeries([], 3, "2026-12-21"))).toBeNull();
  });
  it("detects unusual spending against the previous months", () => {
    const rows = [
      t({ category_id: "food", amount_paise: 300000, occurred_on: "2026-12-05" }),
      t({ category_id: "food", amount_paise: 100000, occurred_on: "2026-11-05" }),
      t({ category_id: "food", amount_paise: 100000, occurred_on: "2026-10-05" }),
      t({ category_id: "food", amount_paise: 100000, occurred_on: "2026-09-05" }),
      t({ category_id: "rent", amount_paise: 500000, occurred_on: "2026-12-01" }),
      t({ category_id: "rent", amount_paise: 500000, occurred_on: "2026-11-01" }),
    ];
    const out = unusualSpending(rows, cats, "2026-12-21");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ name: "Food", current: 300000, average: 100000 });
  });
});

describe("customer / supplier outstanding", () => {
  const invoices = [
    inv({ customer_id: "c1", total_paise: 63000, paid_paise: 20000, status: "partial" }),
    inv({ customer_id: "c1", total_paise: 10000, paid_paise: 10000, status: "paid" }),
    inv({ customer_id: "c2", total_paise: 5000, paid_paise: 0, status: "unpaid" }),
    inv({ customer_id: "c2", total_paise: 99999, paid_paise: 0, status: "void" }),
    inv({ kind: "purchase", supplier_id: "s1", total_paise: 420000, paid_paise: 100000, status: "partial" }),
  ];
  it("sums outstanding per kind and ignores void invoices", () => {
    expect(totalOutstanding(invoices, "sale")).toBe(43000 + 5000);
    expect(totalOutstanding(invoices, "purchase")).toBe(320000);
  });
  it("breaks outstanding down by customer and supplier", () => {
    const c = outstandingByParty(invoices, "sale");
    expect(c.get("c1")).toBe(43000);
    expect(c.get("c2")).toBe(5000);
    expect(outstandingByParty(invoices, "purchase").get("s1")).toBe(320000);
  });
  it("lists overdue invoices", () => {
    const list = [inv({ due_date: "2026-12-01", status: "unpaid" }), inv({ due_date: "2026-12-01", status: "paid" }), inv({ due_date: "2027-01-01" })];
    expect(overdue(list, "2026-12-21")).toHaveLength(1);
  });
});

describe("inventory", () => {
  const products = [
    { is_service: false, is_active: true, stock_qty: 5, low_stock_threshold: 10, purchase_price_paise: 4000 },
    { is_service: false, is_active: true, stock_qty: 50, low_stock_threshold: 10, purchase_price_paise: 1000 },
    { is_service: true, is_active: true, stock_qty: 0, low_stock_threshold: 0, purchase_price_paise: 0 },
    { is_service: false, is_active: false, stock_qty: 0, low_stock_threshold: 5, purchase_price_paise: 100 },
  ];
  it("finds low-stock products (services and inactive items excluded)", () => {
    expect(lowStock(products)).toHaveLength(1);
  });
  it("values stock at purchase price", () => {
    expect(stockValue(products)).toBe(5 * 4000 + 50 * 1000);
    expect(stockValue([{ is_service: false, stock_qty: 2.5, purchase_price_paise: 999 }])).toBe(2498); // 2497.5 -> half up
  });
});

describe("profit and loss", () => {
  const sale = inv({ id: "s1", total_paise: 63000, subtotal_paise: 60000, gst_paise: 3000, paid_paise: 20000, status: "partial", issue_date: "2026-12-05", customer_id: "c1" });
  const oldSale = inv({ id: "s0", subtotal_paise: 99999, total_paise: 99999, issue_date: "2026-11-05" });
  const voided = inv({ id: "sv", subtotal_paise: 77777, total_paise: 77777, status: "void", issue_date: "2026-12-06" });
  const bill = inv({ id: "p1", kind: "purchase", supplier_id: "s1", total_paise: 420000, subtotal_paise: 400000, paid_paise: 100000, status: "partial", issue_date: "2026-12-01" });
  const items = [
    { invoice_id: "s1", quantity: 10, unit_cost_paise: 4000 },
    { invoice_id: "s0", quantity: 1, unit_cost_paise: 1 },
    { invoice_id: "sv", quantity: 100, unit_cost_paise: 1000 },
  ];
  const txns = [
    t({ type: "income", amount_paise: 20000, invoice_id: "s1", category_id: "sales", occurred_on: "2026-12-05" }), // payment received
    t({ type: "income", amount_paise: 5000, occurred_on: "2026-12-07" }), // other income
    t({ type: "expense", amount_paise: 100000, invoice_id: "p1", category_id: "stock", occurred_on: "2026-12-01" }), // supplier payment
    t({ type: "expense", amount_paise: 10000, category_id: "rent", occurred_on: "2026-12-02" }),
    t({ type: "refund", amount_paise: 1000, category_id: "rent", occurred_on: "2026-12-03" }),
  ];
  const pnl = profitAndLoss({ from: "2026-12-01", to: "2026-12-31", invoices: [sale, oldSale, voided, bill], items, txns, categories: cats });

  it("revenue counts sales made (ex-GST) even when unpaid, plus other income", () => {
    expect(pnl.salesRevenue).toBe(60000);
    expect(pnl.otherIncome).toBe(5000);
    expect(pnl.revenue).toBe(65000);
  });
  it("gross profit = revenue - COGS; net profit = gross - operating expenses", () => {
    expect(pnl.cogs).toBe(40000);
    expect(pnl.grossProfit).toBe(25000);
    expect(pnl.operatingExpenses).toBe(9000); // 10000 rent - 1000 refund; stock purchase excluded
    expect(pnl.netProfit).toBe(16000);
  });
  it("keeps cash received separate from revenue and never counts unpaid invoices as cash", () => {
    expect(pnl.cashReceived).toBe(25000);
    expect(pnl.cashReceived).toBeLessThan(pnl.revenue);
    expect(pnl.cashPaidOut).toBe(100000 + 10000 - 1000);
  });
  it("reports outstanding balances", () => {
    expect(pnl.outstandingFromCustomers).toBe(43000 + 99999);
    expect(pnl.outstandingToSuppliers).toBe(320000);
  });
  it("excludes inventory purchases from the expense breakdown", () => {
    expect(pnl.expensesByCategory.map((c) => c.name)).toEqual(["Rent"]);
  });
});
