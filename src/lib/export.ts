import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { paiseToInput } from "./money";
import type { Column, ReportData } from "./reports";

/** Spreadsheet formula-injection guard: cells starting with = + - @ are treated as formulas by Excel. */
export function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvEscape(s: string): string {
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function cellText(col: Column, v: string | number | undefined): string {
  if (v === undefined || v === "") return "";
  if (col.kind === "money") return paiseToInput(Number(v)); // exact decimal, no floats
  if (col.kind === "percent") return `${v}%`;
  return String(v);
}

export function toCSV(report: ReportData): string {
  const lines: string[] = [];
  lines.push(csvEscape(safeCell(report.title)));
  lines.push(csvEscape(safeCell(report.subtitle)));
  lines.push("");
  lines.push(report.columns.map((c) => csvEscape(safeCell(c.header))).join(","));
  const emit = (row: Record<string, string | number>) =>
    lines.push(
      report.columns
        .map((c) => {
          const raw = cellText(c, row[c.key]);
          // numbers (money) must stay numeric; only guard free text
          return csvEscape(c.kind === "text" ? safeCell(raw) : raw);
        })
        .join(","),
    );
  report.rows.forEach(emit);
  if (report.totals) emit(report.totals);
  if (report.note) {
    lines.push("");
    lines.push(csvEscape(safeCell(report.note)));
  }
  // BOM so Excel opens UTF-8 correctly
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export async function toXLSX(report: ReportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MoneyFlow AI";
  wb.created = new Date();
  const ws = wb.addWorksheet(report.title.slice(0, 31));

  ws.addRow([report.title]).font = { bold: true, size: 14 };
  ws.addRow([report.subtitle]).font = { color: { argb: "FF64748B" } };
  ws.addRow([]);
  const head = ws.addRow(report.columns.map((c) => c.header));
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1530" } };

  const addData = (row: Record<string, string | number>, bold = false) => {
    const r = ws.addRow(
      report.columns.map((c) => {
        const v = row[c.key];
        if (v === undefined || v === "") return null;
        if (c.kind === "money") return Number(v) / 100; // display value; source data is integer paise
        if (c.kind === "int") return Number(v);
        if (c.kind === "percent") return Number(v) / 100;
        return safeCell(String(v));
      }),
    );
    r.font = { bold };
    report.columns.forEach((c, i) => {
      const cell = r.getCell(i + 1);
      if (c.kind === "money") cell.numFmt = '[$₹-4009] #,##,##0.00;[Red]-[$₹-4009] #,##,##0.00';
      if (c.kind === "percent") cell.numFmt = "0%";
      if (c.kind !== "text") cell.alignment = { horizontal: "right" };
    });
  };
  report.rows.forEach((r) => addData(r));
  if (report.totals) addData(report.totals, true);
  if (report.note) {
    ws.addRow([]);
    ws.addRow([report.note]).font = { italic: true, color: { argb: "FF64748B" } };
  }
  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 38 : 18;
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Standard PDF fonts have no rupee glyph, so PDFs use "Rs." */
function pdfMoney(paise: number): string {
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const grouped = new Intl.NumberFormat("en-IN").format(rupees);
  return `${neg ? "-" : ""}Rs. ${grouped}.${String(abs % 100).padStart(2, "0")}`;
}

export function toPDF(report: ReportData, businessName: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: report.title, Producer: "MoneyFlow AI" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;

    doc.fillColor("#0b1530").font("Helvetica-Bold").fontSize(18).text(report.title, left, 40);
    doc.fillColor("#64748b").font("Helvetica").fontSize(10).text(`${businessName}  |  ${report.subtitle}`);
    doc.moveDown(1);

    // column widths: first column wider
    const n = report.columns.length;
    const first = n <= 2 ? width * 0.65 : Math.min(width * 0.32, 170);
    const rest = n > 1 ? (width - first) / (n - 1) : 0;
    const widths = report.columns.map((_, i) => (i === 0 ? first : rest));

    const drawRow = (cells: string[], opts: { header?: boolean; bold?: boolean }) => {
      const y = doc.y;
      if (y > doc.page.height - 70) {
        doc.addPage();
        doc.y = 40;
      }
      const rowY = doc.y;
      if (opts.header) {
        doc.rect(left, rowY - 3, width, 18).fill("#0b1530");
      }
      let x = left;
      doc
        .font(opts.header || opts.bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(9)
        .fillColor(opts.header ? "#ffffff" : "#0f172a");
      cells.forEach((text, i) => {
        const isText = report.columns[i].kind === "text";
        doc.text(text, x + 3, rowY, { width: widths[i] - 6, align: isText ? "left" : "right", lineBreak: false, ellipsis: true });
        x += widths[i];
      });
      doc.y = rowY + 16;
      if (!opts.header) {
        doc.moveTo(left, doc.y - 2).lineTo(left + width, doc.y - 2).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
      }
    };
    const fmt = (c: Column, v: string | number | undefined) => {
      if (v === undefined || v === "") return "";
      if (c.kind === "money") return pdfMoney(Number(v));
      if (c.kind === "percent") return `${v}%`;
      return String(v);
    };

    drawRow(report.columns.map((c) => c.header), { header: true });
    for (const r of report.rows) drawRow(report.columns.map((c) => fmt(c, r[c.key])), {});
    if (report.totals) drawRow(report.columns.map((c) => fmt(c, report.totals![c.key])), { bold: true });
    if (report.note) {
      doc.moveDown(1).font("Helvetica-Oblique").fontSize(8).fillColor("#64748b").text(report.note, left, doc.y, { width });
    }
    doc.font("Helvetica").fontSize(8).fillColor("#94a3b8").text(`Generated by MoneyFlow AI on ${new Date().toISOString().slice(0, 10)}`, left, doc.page.height - 50, { width, align: "center" });
    doc.end();
  });
}
