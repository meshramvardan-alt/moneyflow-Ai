import { NextResponse, type NextRequest } from "next/server";
import { getUser, requireContext } from "@/lib/auth/context";
import { loadReport } from "@/lib/report-data";
import { isReportType } from "@/lib/reports";
import { resolveReportRange } from "@/lib/dates";
import { toCSV, toPDF, toXLSX } from "@/lib/export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /reports/export?type=pnl&format=csv|xlsx|pdf&preset=month&from=&to= */
export async function GET(request: NextRequest) {
  // Never serve financial data without a verified session
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const type = sp.get("type");
  const format = sp.get("format");
  if (!isReportType(type)) return NextResponse.json({ error: "Unknown report type" }, { status: 400 });
  if (format !== "csv" && format !== "xlsx" && format !== "pdf") return NextResponse.json({ error: "Unknown format" }, { status: 400 });

  const ctx = await requireContext();
  const range = resolveReportRange(sp.get("preset") ?? undefined, sp.get("from") ?? undefined, sp.get("to") ?? undefined);
  const report = await loadReport(ctx, type, range);

  const safeName = `${type}-${range.from}-to-${range.to}`.replace(/[^a-z0-9-]/gi, "");
  const headers = (mime: string, ext: string) => ({
    "Content-Type": mime,
    "Content-Disposition": `attachment; filename="moneyflow-${safeName}.${ext}"`,
    "Cache-Control": "private, no-store",
  });

  if (format === "csv") return new NextResponse(toCSV(report), { headers: headers("text/csv; charset=utf-8", "csv") });
  if (format === "xlsx") {
    const buf = await toXLSX(report);
    return new NextResponse(new Uint8Array(buf), { headers: headers("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx") });
  }
  const pdf = await toPDF(report, ctx.business.type === "personal" ? "Personal" : ctx.business.name);
  return new NextResponse(new Uint8Array(pdf), { headers: headers("application/pdf", "pdf") });
}
