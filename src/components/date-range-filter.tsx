import Link from "next/link";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import type { DateRange } from "@/lib/dates";

const PRESETS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "last_month", label: "Last month" },
] as const;

/** Preset pills + custom range. Keeps any other query params (`keep`) in the URL. */
export function DateRangeFilter({
  basePath,
  range,
  keep = {},
}: {
  basePath: string;
  range: DateRange;
  keep?: Record<string, string | undefined>;
}) {
  const href = (preset: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(keep)) if (v) p.set(k, v);
    p.set("preset", preset);
    return `${basePath}?${p.toString()}`;
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {PRESETS.map((p) => (
          <Link
            key={p.value}
            href={href(p.value)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              range.preset === p.value ? "bg-navy-800 text-white" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {p.label}
          </Link>
        ))}
      </div>
      <form method="get" action={basePath} className="flex flex-wrap items-center gap-2">
        {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <input type="hidden" name="preset" value="custom" />
        <Input type="date" name="from" defaultValue={range.from} className="h-9 w-[140px]" aria-label="From date" />
        <span className="text-sm text-slate-400">to</span>
        <Input type="date" name="to" defaultValue={range.to} className="h-9 w-[140px]" aria-label="To date" />
        <Button type="submit" size="sm" variant={range.preset === "custom" ? "navy" : "secondary"}>Apply</Button>
      </form>
    </div>
  );
}
