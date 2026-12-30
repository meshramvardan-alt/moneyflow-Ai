import Link from "next/link";
import type { Metadata } from "next";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { requireContext } from "@/lib/auth/context";
import { loadReport } from "@/lib/report-data";
import { isReportType, REPORT_TYPES, type Column, type ReportType } from "@/lib/reports";
import { resolveReportRange } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

const PRESETS = [
  ["today", "Today"], ["week", "This week"], ["month", "This month"], ["last_month", "Last month"], ["year", "This year"], ["fy", "Financial year"],
] as const;

function fmt(c: Column, v: string | number | undefined) {
  if (v === undefined || v === "") return "";
  if (c.kind === "money") return formatINR(Number(v));
  if (c.kind === "percent") return `${v}%`;
  return String(v);
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const type: ReportType = isReportType(sp.type) ? sp.type : "monthly";
  const range = resolveReportRange(sp.preset ?? "month", sp.from, sp.to);
  const report = await loadReport(ctx, type, range);

  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ type, preset: sp.preset ?? "month", ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}), ...extra });
    return p.toString();
  };

  return (
    <>
      <PageHeader title="Reports and analytics" description="Daily to annual reports, profit and loss, cash flow and more. Download as CSV, Excel or PDF." />

      <Card className="mb-6 p-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-slate-700" htmlFor="type">Report</label>
            <Select id="type" name="type" defaultValue={type} className="w-64">
              {REPORT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-slate-700" htmlFor="from">From</label>
            <Input id="from" type="date" name="from" defaultValue={range.from} className="w-40" />
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-slate-700" htmlFor="to">To</label>
            <Input id="to" type="date" name="to" defaultValue={range.to} className="w-40" />
          </div>
          <input type="hidden" name="preset" value="custom" />
          <Button type="submit" variant="navy">Show report</Button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {PRESETS.map(([v, label]) => (
            <Link
              key={v}
              href={`/reports?type=${type}&preset=${v}`}
              className={cn("rounded-lg border px-3 py-1.5 text-sm font-medium", (sp.preset ?? "month") === v ? "border-navy-800 bg-navy-800 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}
            >
              {label}
            </Link>
          ))}
        </div>
      </Card>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{report.title}</h2>
          <p className="text-sm text-slate-500">{report.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary" size="sm"><a href={`/reports/export?${qs({ format: "csv" })}`}><Download className="h-4 w-4" /> CSV</a></Button>
          <Button asChild variant="secondary" size="sm"><a href={`/reports/export?${qs({ format: "xlsx" })}`}><FileSpreadsheet className="h-4 w-4" /> Excel</a></Button>
          <Button asChild variant="secondary" size="sm"><a href={`/reports/export?${qs({ format: "pdf" })}`}><FileText className="h-4 w-4" /> PDF</a></Button>
        </div>
      </div>

      {report.rows.length === 0 ? (
        <EmptyState title="No data for this period" description="Try a different date range." />
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>{report.columns.map((c) => <Th key={c.key} className={c.kind === "text" ? "" : "text-right"}>{c.header}</Th>)}</tr>
            </thead>
            <tbody>
              {report.rows.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50/70">
                  {report.columns.map((c) => (
                    <Td key={c.key} className={cn(c.kind !== "text" && "num text-right", c.kind === "money" && Number(r[c.key]) < 0 && "text-danger", /^(Total|Gross profit|Net profit|Net change)/.test(String(r[report.columns[0].key])) && "font-semibold")}>
                      {fmt(c, r[c.key])}
                    </Td>
                  ))}
                </tr>
              ))}
              {report.totals && (
                <tr className="bg-slate-50 font-semibold">
                  {report.columns.map((c) => <Td key={c.key} className={cn(c.kind !== "text" && "num text-right")}>{fmt(c, report.totals![c.key])}</Td>)}
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
      )}
      {report.note && <p className="mt-3 text-xs text-slate-500">{report.note}</p>}
    </>
  );
}
