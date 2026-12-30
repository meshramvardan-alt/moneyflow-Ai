/** Date helpers. All dates are ISO "YYYY-MM-DD" strings in India Standard Time. */

export const TZ = "Asia/Kolkata";

export function todayISO(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

function parts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}
function fromUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}
function toUTC(iso: string): Date {
  const { y, m, d } = parts(iso);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(iso: string, days: number): string {
  const dt = toUTC(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUTC(dt);
}

export function startOfMonth(iso: string): string {
  const { y, m } = parts(iso);
  return `${y}-${String(m).padStart(2, "0")}-01`;
}

export function endOfMonth(iso: string): string {
  const { y, m } = parts(iso);
  return fromUTC(new Date(Date.UTC(y, m, 0)));
}

export function addMonths(iso: string, months: number): string {
  const { y, m } = parts(iso);
  const dt = new Date(Date.UTC(y, m - 1 + months, 1));
  return fromUTC(dt);
}

/** Monday-based week start. */
export function startOfWeek(iso: string): string {
  const dt = toUTC(iso);
  const dow = (dt.getUTCDay() + 6) % 7; // Mon=0
  dt.setUTCDate(dt.getUTCDate() - dow);
  return fromUTC(dt);
}

export type RangePreset = "today" | "week" | "month" | "last_month" | "custom";

export interface DateRange {
  preset: RangePreset;
  from: string;
  to: string;
  label: string;
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isISODate = (s: unknown): s is string =>
  typeof s === "string" && ISO_RE.test(s) && !Number.isNaN(toUTC(s).getTime()) && fromUTC(toUTC(s)) === s;

export function resolveRange(
  preset: string | undefined,
  from?: string,
  to?: string,
  today: string = todayISO(),
): DateRange {
  switch (preset) {
    case "today":
      return { preset: "today", from: today, to: today, label: "Today" };
    case "week":
      return { preset: "week", from: startOfWeek(today), to: today, label: "This week" };
    case "last_month": {
      const s = addMonths(startOfMonth(today), -1);
      return { preset: "last_month", from: s, to: endOfMonth(s), label: "Last month" };
    }
    case "custom":
      if (isISODate(from) && isISODate(to) && from <= to) {
        return { preset: "custom", from, to, label: `${from} to ${to}` };
      }
    // fallthrough to month if the custom range is invalid
    default:
      return { preset: "month", from: startOfMonth(today), to: endOfMonth(today), label: "This month" };
  }
}

/** Calendar year (Jan-Dec) or Indian financial year (Apr-Mar) containing `today`. */
export function yearRange(kind: "year" | "fy", today: string = todayISO()): DateRange {
  const { y, m } = parts(today);
  if (kind === "year") return { preset: "custom", from: `${y}-01-01`, to: `${y}-12-31`, label: `Calendar year ${y}` };
  const startYear = m >= 4 ? y : y - 1;
  return { preset: "custom", from: `${startYear}-04-01`, to: `${startYear + 1}-03-31`, label: `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}` };
}

/** Range resolver for reports: dashboard presets plus calendar year and financial year. */
export function resolveReportRange(preset: string | undefined, from?: string, to?: string, today: string = todayISO()): DateRange {
  if (preset === "year" || preset === "fy") return yearRange(preset, today);
  return resolveRange(preset, from, to, today);
}

export function monthLabel(iso: string): string {
  const dt = toUTC(iso);
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }).format(dt);
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(toUTC(iso));
}

/** List of first-of-month dates for the last n months, oldest first, ending with the month of `today`. */
export function lastMonths(n: number, today: string = todayISO()): string[] {
  const cur = startOfMonth(today);
  return Array.from({ length: n }, (_, i) => addMonths(cur, i - (n - 1)));
}
