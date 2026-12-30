import { z } from "zod";
import { toPaise, MoneyError } from "./money";
import { isISODate } from "./dates";

/** Strip control characters and trim. Output is always escaped by React; exports are guarded separately. */
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();

export const text = (max = 200) => z.string().transform(clean).pipe(z.string().max(max, `Must be at most ${max} characters`));
export const requiredText = (max = 200) =>
  z.string().transform(clean).pipe(z.string().min(1, "Required").max(max, `Must be at most ${max} characters`));
export const optionalText = (max = 500) =>
  z
    .string()
    .optional()
    .transform((v) => (v ? clean(v) : ""))
    .pipe(z.string().max(max, `Must be at most ${max} characters`))
    .transform((v) => (v === "" ? null : v));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid = z.string().regex(UUID_RE, "Invalid selection");
export const optionalUuid = z
  .string()
  .optional()
  .transform((v) => (v && v !== "" ? v : null))
  .pipe(z.string().regex(UUID_RE, "Invalid selection").nullable());

export const isoDate = z.string().refine(isISODate, "Enter a valid date");
export const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(z.string().refine(isISODate, "Enter a valid date").nullable());

/** "1,250.50" -> 125050 paise, must be > 0 */
export const money = z.string().transform((s, ctx) => {
  try {
    const p = toPaise(s);
    if (p <= 0) {
      ctx.addIssue({ code: "custom", message: "Must be greater than zero" });
      return z.NEVER;
    }
    return p;
  } catch (e) {
    ctx.addIssue({ code: "custom", message: e instanceof MoneyError ? e.message : "Invalid amount" });
    return z.NEVER;
  }
});
/** like money() but allows 0 and empty (-> 0) */
export const moneyOrZero = z
  .string()
  .optional()
  .transform((s, ctx) => {
    if (!s || s.trim() === "") return 0;
    try {
      return toPaise(s);
    } catch (e) {
      ctx.addIssue({ code: "custom", message: e instanceof MoneyError ? e.message : "Invalid amount" });
      return z.NEVER;
    }
  });

export const decimal = (label = "Number", max = 1_000_000) =>
  z.string().transform((s, ctx) => {
    const v = s.replace(/,/g, "").trim();
    if (!/^\d+(\.\d{1,3})?$/.test(v) || Number(v) > max) {
      ctx.addIssue({ code: "custom", message: `${label} must be a positive number (max 3 decimals)` });
      return z.NEVER;
    }
    return Number(v);
  });

export const gstRate = z
  .string()
  .optional()
  .transform((s, ctx) => {
    const v = (s ?? "").trim();
    if (v === "") return 0;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(v) || Number(v) > 100) {
      ctx.addIssue({ code: "custom", message: "GST rate must be between 0 and 100" });
      return z.NEVER;
    }
    return Number(v);
  });

export const paymentMethod = z.enum(["cash", "upi", "bank_transfer", "credit_card", "debit_card"]);
export const txnType = z.enum(["income", "expense", "transfer", "refund"]);

// ---------- auth ----------
export const registerSchema = z.object({
  full_name: requiredText(100),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  password: z.string().min(8, "Use at least 8 characters").max(72),
});
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  password: z.string().min(1, "Required"),
  next: z.string().optional(),
});
export const forgotSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")) });
export const resetSchema = z
  .object({ password: z.string().min(8, "Use at least 8 characters").max(72), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });
export const profileSchema = z.object({
  full_name: requiredText(100),
  phone: optionalText(20),
});

// ---------- business ----------
export const businessSchema = z.object({
  name: requiredText(120),
  gstin: optionalText(20),
  address: optionalText(300),
});
export const memberSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  role: z.enum(["employee", "owner"]).default("employee"),
});
export const accountSchema = z.object({
  name: requiredText(60),
  type: z.enum(["cash", "bank", "wallet", "credit_card"]),
  opening_balance: z
    .string()
    .optional()
    .transform((s, ctx) => {
      const v = (s ?? "").trim();
      if (v === "") return 0;
      const neg = v.startsWith("-");
      try {
        const p = toPaise(neg ? v.slice(1) : v);
        return neg ? -p : p;
      } catch {
        ctx.addIssue({ code: "custom", message: "Enter a valid amount" });
        return z.NEVER;
      }
    }),
});
export const categorySchema = z.object({
  name: requiredText(60),
  kind: z.enum(["income", "expense"]),
});

// ---------- transactions ----------
export const transactionSchema = z
  .object({
    type: txnType,
    amount: money,
    account_id: uuid,
    to_account_id: optionalUuid,
    category_id: optionalUuid,
    payment_method: paymentMethod,
    occurred_on: isoDate,
    description: optionalText(200),
    notes: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.type === "transfer") {
      if (!v.to_account_id) ctx.addIssue({ code: "custom", path: ["to_account_id"], message: "Choose the account to transfer to" });
      else if (v.to_account_id === v.account_id)
        ctx.addIssue({ code: "custom", path: ["to_account_id"], message: "Choose a different account" });
    }
  })
  .transform((v) => (v.type === "transfer" ? { ...v, category_id: null } : { ...v, to_account_id: null }));

// ---------- parties & products ----------
export const partySchema = z.object({
  name: requiredText(120),
  phone: optionalText(20),
  email: z
    .string()
    .optional()
    .transform((v) => (v ? v.trim() : ""))
    .pipe(z.union([z.literal(""), z.email("Enter a valid email")]))
    .transform((v) => (v === "" ? null : v)),
  address: optionalText(300),
  gstin: optionalText(20),
  notes: optionalText(500),
});

export const productSchema = z.object({
  name: requiredText(120),
  sku: optionalText(40),
  unit: requiredText(15).default("pcs"),
  is_service: z.string().optional().transform((v) => v === "on" || v === "true"),
  purchase_price: moneyOrZero,
  selling_price: moneyOrZero,
  gst_rate: gstRate,
  low_stock_threshold: z.string().optional().transform((v) => (v && v.trim() !== "" ? Number(v) : 0)).pipe(z.number().min(0).max(1_000_000)),
  opening_stock: z.string().optional().transform((v) => (v && v.trim() !== "" ? Number(v) : 0)).pipe(z.number().min(0).max(1_000_000)),
});

export const stockAdjustSchema = z.object({
  product_id: uuid,
  direction: z.enum(["in", "out"]),
  quantity: decimal("Quantity"),
  note: optionalText(200),
});

// ---------- invoices ----------
export const invoiceItemsSchema = z
  .array(
    z.object({
      product_id: z.string().nullable().optional(),
      description: z.string().max(200).optional(),
      quantity: z.union([z.string(), z.number()]),
      unit_price: z.string().optional(), // rupees as typed
      gst_rate: z.union([z.string(), z.number()]).optional(),
    }),
  )
  .min(1, "Add at least one item")
  .max(100, "Too many items");

export const invoiceSchema = z.object({
  party_id: optionalUuid,
  issue_date: isoDate,
  due_date: optionalDate,
  paid: moneyOrZero,
  payment_method: paymentMethod.default("cash"),
  account_id: optionalUuid,
  notes: optionalText(500),
  items: z.string().transform((s, ctx) => {
    try {
      return JSON.parse(s) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Invalid items" });
      return z.NEVER;
    }
  }),
});

export const paymentSchema = z.object({
  invoice_id: uuid,
  amount: money,
  payment_method: paymentMethod,
  account_id: uuid,
  paid_on: isoDate,
  note: optionalText(200),
});

// ---------- personal finance ----------
export const budgetSchema = z.object({
  category_id: uuid,
  month: isoDate.refine((d) => d.endsWith("-01"), "Pick the first day of the month"),
  limit: money,
  alert_pct: z.string().transform(Number).pipe(z.number().int().min(1).max(100)).default(80),
});
export const goalSchema = z.object({
  name: requiredText(80),
  target: money,
  saved: moneyOrZero,
  target_date: optionalDate,
});
export const goalDepositSchema = z.object({ goal_id: uuid, amount: money });
export const recurringSchema = z.object({
  description: requiredText(120),
  type: z.enum(["income", "expense"]),
  amount: money,
  account_id: uuid,
  category_id: optionalUuid,
  payment_method: paymentMethod,
  frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
  next_run_on: isoDate,
  end_on: optionalDate,
  is_subscription: z.string().optional().transform((v) => v === "on" || v === "true"),
});

export type InvoiceItemInput = z.infer<typeof invoiceItemsSchema>[number];
