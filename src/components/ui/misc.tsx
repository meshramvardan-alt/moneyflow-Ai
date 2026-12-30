import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { formatINR } from "@/lib/money";

const badge = cva("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", {
  variants: {
    tone: {
      neutral: "bg-slate-100 text-slate-700",
      green: "bg-brand-soft text-green-800",
      red: "bg-danger-soft text-red-800",
      amber: "bg-amber-100 text-amber-800",
      blue: "bg-blue-100 text-blue-800",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Badge({ className, tone, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}

export function Alert({ tone = "red", children }: { tone?: "red" | "green" | "amber"; children: React.ReactNode }) {
  const tones = {
    red: "border-red-200 bg-danger-soft text-red-800",
    green: "border-green-200 bg-brand-soft text-green-800",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
  };
  return <div role="alert" className={cn("rounded-xl border px-4 py-3 text-sm", tones[tone])}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <p className="font-medium text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Amount in paise, green when positive / red when negative (opt-in) */
export function Money({
  paise,
  tone = "auto",
  className,
  showPaise = true,
}: {
  paise: number;
  tone?: "auto" | "income" | "expense" | "neutral";
  className?: string;
  showPaise?: boolean;
}) {
  const color =
    tone === "income" ? "text-brand-dark"
    : tone === "expense" ? "text-danger"
    : tone === "auto" ? (paise < 0 ? "text-danger" : "text-slate-900")
    : "text-slate-900";
  return <span className={cn("num", color, className)}>{formatINR(paise, { showPaise })}</span>;
}

export function StatCard({
  label,
  value,
  sub,
  tone = "neutral",
  icon,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "neutral" | "positive" | "negative";
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition-shadow hover:shadow-md">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-slate-500">{label}</p>
        {icon && (
          <span
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg",
              tone === "positive" ? "bg-brand-soft text-brand-dark" : tone === "negative" ? "bg-danger-soft text-danger" : "bg-slate-100 text-slate-600",
            )}
          >
            {icon}
          </span>
        )}
      </div>
      <p className={cn("num mt-2 text-2xl font-semibold tracking-tight", tone === "positive" && "text-brand-dark", tone === "negative" && "text-danger")}>
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function ProgressBar({ pct, state = "ok" }: { pct: number; state?: "ok" | "warning" | "exceeded" }) {
  const color = state === "exceeded" ? "bg-danger" : state === "warning" ? "bg-amber-500" : "bg-brand";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.min(pct, 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full", color)} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-sm", className)} {...props} />
    </div>
  );
}
export const Th = ({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
  <th className={cn("whitespace-nowrap border-b border-slate-200 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500", className)} {...props} />
);
export const Td = ({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn("border-b border-slate-100 px-4 py-3 align-middle", className)} {...props} />
);

/** Collapsible panel (no JS needed) used for "add" forms */
export function Panel({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-2xl border border-slate-200/80 bg-white shadow-card">
      <summary className="flex cursor-pointer items-center justify-between px-5 py-3.5 text-sm font-semibold text-slate-800">
        <span>{title}</span>
        <span className="text-slate-400 transition-transform group-open:rotate-45 text-lg leading-none">+</span>
      </summary>
      <div className="border-t border-slate-100 p-5">{children}</div>
    </details>
  );
}
