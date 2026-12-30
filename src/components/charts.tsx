"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { formatCompactINR, formatINR } from "@/lib/money";

const GREEN = "#16a34a";
const RED = "#dc2626";
const PALETTE = ["#0b1530", "#16a34a", "#2563eb", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2", "#db2777", "#65a30d", "#64748b"];

type Fmt = (v: unknown) => string;
const money: Fmt = (v) => formatINR(Number(v));

const axis = { fontSize: 12, fill: "#64748b" };
const tooltipStyle = { borderRadius: 12, border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(0,0,0,.08)", fontSize: 13 };

export function IncomeExpenseChart({ data }: { data: { label: string; income: number; expense: number }[] }) {
  return (
    <div className="h-72 w-full" role="img" aria-label="Income versus expense by month">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompactINR(Number(v))} width={56} />
          <Tooltip formatter={money} contentStyle={tooltipStyle} cursor={{ fill: "#f1f5f9" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="income" name="Income" fill={GREEN} radius={[6, 6, 0, 0]} maxBarSize={28} />
          <Bar dataKey="expense" name="Expense" fill={RED} radius={[6, 6, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CashFlowChart({ data }: { data: { label: string; net: number }[] }) {
  return (
    <div className="h-72 w-full" role="img" aria-label="Net cash flow by month">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
          <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompactINR(Number(v))} width={56} />
          <Tooltip formatter={(v) => [money(v), "Net cash flow"]} contentStyle={tooltipStyle} cursor={{ fill: "#f1f5f9" }} />
          <ReferenceLine y={0} stroke="#94a3b8" />
          <Bar dataKey="net" name="Net cash flow" radius={[6, 6, 6, 6]} maxBarSize={36}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.net >= 0 ? GREEN : RED} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryPie({ data }: { data: { name: string; total: number }[] }) {
  const total = data.reduce((s, d) => s + d.total, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="h-56 w-56 shrink-0" role="img" aria-label="Expense breakdown by category">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="total" nameKey="name" innerRadius={58} outerRadius={92} paddingAngle={2} stroke="none">
              {data.map((_, i) => (
                <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip formatter={money} contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {data.slice(0, 8).map((d, i) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="flex-1 truncate text-slate-700">{d.name}</span>
            <span className="num font-medium text-slate-900">{formatINR(d.total, { showPaise: false })}</span>
            <span className="w-10 text-right text-xs text-slate-500">{total ? Math.round((d.total * 100) / total) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
