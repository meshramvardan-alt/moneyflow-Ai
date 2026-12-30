/**
 * Money helpers. All amounts are INTEGER PAISE (1 INR = 100 paise).
 * No floating-point arithmetic is ever used for money: parsing is done on the decimal
 * string, and tax/line maths uses BigInt integer division with round-half-up
 * (identical to PostgreSQL's round(numeric) for positive values).
 */

export class MoneyError extends Error {}

/** Parse "1,234.50", "₹ 99", "12.5" into paise. Rejects more than 2 decimals and negatives. */
export function toPaise(input: string | number | null | undefined): number {
  if (input === null || input === undefined) throw new MoneyError("Amount is required");
  let s = typeof input === "number" ? String(input) : input;
  s = s.replace(/[₹,\s]/g, "").replace(/^INR/i, "");
  if (s === "") throw new MoneyError("Amount is required");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    throw new MoneyError("Enter a valid amount with at most 2 decimals, e.g. 1250.50");
  }
  const [rupees, frac = ""] = s.split(".");
  const paise = BigInt(rupees) * 100n + BigInt(frac.padEnd(2, "0") || "0");
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) throw new MoneyError("Amount is too large");
  return Number(paise);
}

/** Paise -> "1234.50" (plain decimal string, handy for form inputs). */
export function paiseToInput(paise: number): string {
  const neg = paise < 0;
  const abs = Math.abs(Math.trunc(paise));
  const r = Math.floor(abs / 100);
  const p = abs % 100;
  return `${neg ? "-" : ""}${r}.${String(p).padStart(2, "0")}`;
}

const inGroup = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Format paise as ₹1,23,456.50 (Indian digit grouping, exact integer maths). */
export function formatINR(paise: number, opts: { showPaise?: boolean; sign?: boolean } = {}): string {
  const { showPaise = true, sign = false } = opts;
  const neg = paise < 0;
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const frac = abs % 100;
  let out = "₹" + inGroup.format(rupees);
  if (showPaise) out += "." + String(frac).padStart(2, "0");
  if (neg) return "-" + out;
  return sign && paise > 0 ? "+" + out : out;
}

/** Compact form for chart axes: ₹1.2L, ₹3.5K, ₹2Cr */
export function formatCompactINR(paise: number): string {
  const rupees = paise / 100;
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`;
  return `${sign}₹${Math.round(abs)}`;
}
const trim = (n: number) => String(Math.round(n * 10) / 10);

/** Sum of integer paise values. */
export function sumPaise(values: Iterable<number>): number {
  let total = 0n;
  for (const v of values) total += BigInt(Math.trunc(v));
  return Number(total);
}

function decimalToScaled(value: number | string, scale: number): bigint {
  // Convert a decimal quantity/rate (max `scale` decimals) to an integer without float maths.
  const s = String(value);
  if (!/^\d+(\.\d+)?$/.test(s)) throw new MoneyError("Invalid number");
  const [i, f = ""] = s.split(".");
  return BigInt(i) * 10n ** BigInt(scale) + BigInt(f.slice(0, scale).padEnd(scale, "0"));
}

function roundDiv(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator); // round half up, non-negative
}

/** qty (up to 3 decimals) x unit price in paise -> line subtotal in paise. */
export function lineSubtotal(quantity: number | string, unitPricePaise: number): number {
  const q = decimalToScaled(quantity, 3);
  return Number(roundDiv(q * BigInt(unitPricePaise), 1000n));
}

/** GST on a subtotal. rate is a percentage with up to 2 decimals, e.g. 18 or 2.5. */
export function gstAmount(subtotalPaise: number, ratePercent: number | string): number {
  const r = decimalToScaled(ratePercent, 2);
  return Number(roundDiv(BigInt(subtotalPaise) * r, 10000n));
}

export interface LineInput {
  quantity: number | string;
  unitPricePaise: number;
  gstRate: number | string;
}
export interface InvoiceTotals {
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
}

/** Same arithmetic as the create_invoice() SQL function. */
export function invoiceTotals(lines: LineInput[]): InvoiceTotals {
  let sub = 0;
  let gst = 0;
  for (const l of lines) {
    const ls = lineSubtotal(l.quantity, l.unitPricePaise);
    sub += ls;
    gst += gstAmount(ls, l.gstRate);
  }
  return { subtotalPaise: sub, gstPaise: gst, totalPaise: sub + gst };
}

/** Whole-number percentage of part/whole using integer maths. Returns 0 when whole is 0. */
export function percentOf(part: number, whole: number): number {
  if (whole === 0) return 0;
  return Math.round((part * 100) / whole);
}
