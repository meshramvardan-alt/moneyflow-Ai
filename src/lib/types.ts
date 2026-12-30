export type TxnType = "income" | "expense" | "transfer" | "refund";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "credit_card" | "debit_card";
export type InvoiceKind = "sale" | "purchase";
export type InvoiceStatus = "unpaid" | "partial" | "paid" | "void";
export type Role = "owner" | "employee";

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "credit_card", label: "Credit card" },
  { value: "debit_card", label: "Debit card" },
];

export const TXN_TYPES: { value: TxnType; label: string }[] = [
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
  { value: "transfer", label: "Transfer" },
  { value: "refund", label: "Refund" },
];

export interface Business {
  id: string;
  name: string;
  type: "personal" | "business";
  owner_id: string;
  currency: string;
  gstin: string | null;
  address: string | null;
}

export interface Account {
  id: string;
  name: string;
  type: "cash" | "bank" | "wallet" | "credit_card";
  opening_balance_paise: number;
  is_archived: boolean;
}

export interface AccountBalance {
  account_id: string;
  name: string;
  type: string;
  is_archived: boolean;
  balance_paise: number;
}

export interface Category {
  id: string;
  name: string;
  kind: "income" | "expense";
  is_inventory: boolean;
}

export interface Txn {
  id: string;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  type: TxnType;
  amount_paise: number;
  payment_method: PaymentMethod;
  occurred_on: string;
  description: string | null;
  notes: string | null;
  customer_id: string | null;
  supplier_id: string | null;
  invoice_id: string | null;
  payment_record_id: string | null;
  created_at?: string;
}

export interface Invoice {
  id: string;
  kind: InvoiceKind;
  number: string;
  customer_id: string | null;
  supplier_id: string | null;
  issue_date: string;
  due_date: string | null;
  status: InvoiceStatus;
  subtotal_paise: number;
  gst_paise: number;
  total_paise: number;
  paid_paise: number;
  notes: string | null;
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  product_id: string | null;
  description: string;
  quantity: number;
  unit_price_paise: number;
  unit_cost_paise: number;
  gst_rate: number;
  line_subtotal_paise: number;
  line_gst_paise: number;
}

export interface Product {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  is_service: boolean;
  purchase_price_paise: number;
  selling_price_paise: number;
  gst_rate: number;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: boolean;
}

export interface Party {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
  notes: string | null;
}

export interface Budget {
  id: string;
  category_id: string;
  month: string;
  limit_paise: number;
  alert_pct: number;
}

export interface SavingsGoal {
  id: string;
  name: string;
  target_paise: number;
  saved_paise: number;
  target_date: string | null;
  is_completed: boolean;
}

export interface Recurring {
  id: string;
  account_id: string;
  category_id: string | null;
  type: "income" | "expense";
  amount_paise: number;
  payment_method: PaymentMethod;
  description: string;
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  next_run_on: string;
  end_on: string | null;
  is_subscription: boolean;
  is_active: boolean;
}
