import { describe, it, expect } from "vitest";
import {
  toPaise, formatINR, paiseToInput, sumPaise, lineSubtotal, gstAmount, invoiceTotals, percentOf, formatCompactINR,
} from "@/lib/money";
import { resolveRange, startOfWeek, addMonths, lastMonths, endOfMonth, isISODate } from "@/lib/dates";

describe("toPaise (no floating point)", () => {
  it("parses common inputs exactly", () => {
    expect(toPaise("0")).toBe(0);
    expect(toPaise("199")).toBe(19900);
    expect(toPaise("1,234.50")).toBe(123450);
    expect(toPaise("₹ 99.5")).toBe(9950);
    expect(toPaise("0.07")).toBe(7);
    expect(toPaise(12.34)).toBe(1234);
  });
  it("is exact where float maths fails", () => {
    expect(Math.round(0.07 * 100)).toBe(7); // float happens to work here...
    expect(1.005 * 100).not.toBe(100.5); // ...but this is the classic float trap
    expect(toPaise("1.005".slice(0, 4))).toBe(100); // 1.00
    expect(toPaise("19.99") + toPaise("0.01")).toBe(2000);
    expect(toPaise("0.1") + toPaise("0.2")).toBe(30); // 0.1 + 0.2 !== 0.3 in floats
  });
  it("rejects bad input", () => {
    for (const bad of ["", "abc", "-5", "1.234", "1..2", "12.", "1e5"]) {
      expect(() => toPaise(bad)).toThrow();
    }
    expect(() => toPaise(null)).toThrow();
  });
});

describe("formatting", () => {
  it("uses Indian digit grouping", () => {
    expect(formatINR(123456789)).toBe("₹12,34,567.89");
    expect(formatINR(100000)).toBe("₹1,000.00");
    expect(formatINR(5)).toBe("₹0.05");
    expect(formatINR(-250050)).toBe("-₹2,500.50");
    expect(formatINR(1234500, { showPaise: false })).toBe("₹12,345");
    expect(formatINR(500, { sign: true })).toBe("+₹5.00");
  });
  it("round-trips for form inputs", () => {
    expect(paiseToInput(123450)).toBe("1234.50");
    expect(toPaise(paiseToInput(98765))).toBe(98765);
  });
  it("compacts chart labels", () => {
    expect(formatCompactINR(12_000_000)).toBe("₹1.2L");
    expect(formatCompactINR(350_000)).toBe("₹3.5K");
    expect(formatCompactINR(-350_000)).toBe("-₹3.5K");
  });
});

describe("sums, tax and invoice maths", () => {
  it("sums exactly", () => {
    expect(sumPaise([10, 20, 30])).toBe(60);
    expect(sumPaise([])).toBe(0);
  });
  it("matches the SQL rounding used by create_invoice()", () => {
    expect(lineSubtotal(10, 6000)).toBe(60000);
    expect(lineSubtotal("2.5", 3999)).toBe(9998); // 9997.5 rounds half up
    expect(lineSubtotal("0.333", 1000)).toBe(333);
    expect(gstAmount(60000, 5)).toBe(3000);
    expect(gstAmount(9998, 18)).toBe(1800); // 1799.64
    expect(gstAmount(1050, "2.5")).toBe(26); // 26.25
  });
  it("totals an invoice with mixed GST rates", () => {
    const t = invoiceTotals([
      { quantity: 100, unitPricePaise: 4000, gstRate: 5 },
      { quantity: 1, unitPricePaise: 250000, gstRate: 18 },
    ]);
    expect(t).toEqual({ subtotalPaise: 650000, gstPaise: 20000 + 45000, totalPaise: 715000 });
  });
  it("percentOf handles zero", () => {
    expect(percentOf(50, 200)).toBe(25);
    expect(percentOf(5, 0)).toBe(0);
  });
});

describe("date ranges", () => {
  const today = "2026-12-21"; // Monday
  it("resolves presets", () => {
    expect(resolveRange("today", undefined, undefined, today)).toMatchObject({ from: today, to: today });
    expect(resolveRange("week", undefined, undefined, today).from).toBe("2026-12-21");
    expect(resolveRange("month", undefined, undefined, today)).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(resolveRange("last_month", undefined, undefined, today)).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
  });
  it("accepts a valid custom range and falls back otherwise", () => {
    expect(resolveRange("custom", "2026-01-05", "2026-02-10", today)).toMatchObject({ preset: "custom", from: "2026-01-05", to: "2026-02-10" });
    expect(resolveRange("custom", "2026-02-10", "2026-01-05", today).preset).toBe("month");
    expect(resolveRange("custom", "garbage", undefined, today).preset).toBe("month");
  });
  it("handles month and week boundaries", () => {
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21"); // Sunday -> Monday
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(lastMonths(3, today)).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"]);
    expect(isISODate("2026-02-30")).toBe(false);
  });
});
