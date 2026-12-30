"use client";

import { switchBusinessAction } from "@/lib/actions/business";

export function BusinessSwitcher({
  current,
  options,
}: {
  current: string;
  options: { id: string; name: string; type: "personal" | "business"; role: string }[];
}) {
  return (
    <form action={switchBusinessAction}>
      <label className="mb-1 block px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400/80" htmlFor="business_id">
        Workspace
      </label>
      <select
        id="business_id"
        name="business_id"
        defaultValue={current}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-brand/60"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id} className="text-slate-900">
            {o.type === "personal" ? "Personal" : o.name}
            {o.role === "employee" ? " (employee)" : ""}
          </option>
        ))}
      </select>
    </form>
  );
}
