import { Money } from "@/components/ui/misc";
import type { ProfitAndLoss } from "@/lib/finance";
import { cn } from "@/lib/utils";

function Row({ label, paise, bold, indent, tone }: { label: string; paise: number; bold?: boolean; indent?: boolean; tone?: "income" | "expense" | "neutral" | "auto" }) {
  return (
    <div className={cn("flex items-center justify-between py-2 text-sm", bold && "border-t border-slate-200 font-semibold", indent && "pl-4 text-slate-600")}>
      <span>{label}</span>
      <Money paise={paise} tone={tone ?? "neutral"} />
    </div>
  );
}

export function PnLTable({ pnl }: { pnl: ProfitAndLoss }) {
  return (
    <div className="divide-y divide-slate-100">
      <Row label="Sales revenue (ex-GST)" paise={pnl.salesRevenue} indent />
      <Row label="Other income" paise={pnl.otherIncome} indent />
      <Row label="Revenue" paise={pnl.revenue} bold />
      <Row label="Cost of goods sold" paise={-pnl.cogs} indent tone="expense" />
      <Row label="Gross profit" paise={pnl.grossProfit} bold tone="auto" />
      <Row label="Operating expenses" paise={-pnl.operatingExpenses} indent tone="expense" />
      <Row label="Net profit" paise={pnl.netProfit} bold tone="auto" />
      <div className="pt-3 text-xs text-slate-500">
        Not part of profit: cash received {" "}
        <Money paise={pnl.cashReceived} tone="income" /> · customers still owe <Money paise={pnl.outstandingFromCustomers} tone="neutral" /> · you owe suppliers <Money paise={pnl.outstandingToSuppliers} tone="neutral" />
      </div>
    </div>
  );
}
