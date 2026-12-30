import { LogOut } from "lucide-react";
import { requireContext } from "@/lib/auth/context";
import { hasSupabaseEnv } from "@/lib/env";
import { AppShell } from "@/components/shell/app-shell";
import { BusinessSwitcher } from "@/components/shell/business-switcher";
import { SetupNeeded } from "@/components/setup-needed";
import { logoutAction } from "@/lib/actions/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!hasSupabaseEnv()) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-card">
          <SetupNeeded />
        </div>
      </main>
    );
  }

  const ctx = await requireContext();
  const { count } = await ctx.supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("business_id", ctx.business.id)
    .eq("is_read", false);

  const initials = (ctx.profile.full_name || ctx.profile.email || "?")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <AppShell
      type={ctx.business.type}
      unread={count ?? 0}
      switcher={
        <BusinessSwitcher
          current={ctx.business.id}
          options={ctx.memberships.map((m) => ({ id: m.business.id, name: m.business.name, type: m.business.type, role: m.role }))}
        />
      }
      userMenu={
        <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/20 text-sm font-semibold text-brand">{initials}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{ctx.profile.full_name || "Your account"}</p>
            <p className="truncate text-xs text-slate-400">{ctx.profile.email}</p>
          </div>
          <form action={logoutAction}>
            <button type="submit" aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white">
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
