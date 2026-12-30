import type { Metadata } from "next";
import { AlertTriangle, Bell, CalendarClock, PackageMinus, PiggyBank, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { requireContext } from "@/lib/auth/context";
import { getNotifications } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { generateNotifications } from "@/lib/notifications";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { InlineAction } from "@/components/action-form";
import { markAllReadAction, markReadAction } from "@/lib/actions/notifications";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notifications" };

const ICONS: Record<string, [LucideIcon, string]> = {
  budget_exceeded: [AlertTriangle, "bg-danger-soft text-danger"],
  budget_warning: [AlertTriangle, "bg-amber-100 text-amber-700"],
  low_stock: [PackageMinus, "bg-amber-100 text-amber-700"],
  payment_pending: [Wallet, "bg-danger-soft text-danger"],
  recurring_upcoming: [CalendarClock, "bg-blue-100 text-blue-700"],
  unusual_spending: [TrendingUp, "bg-amber-100 text-amber-700"],
  monthly_summary: [PiggyBank, "bg-brand-soft text-brand-dark"],
};

export default async function NotificationsPage() {
  const ctx = await requireContext();
  try {
    await generateNotifications(ctx);
  } catch (e) {
    console.error("notification generation failed", e);
  }
  const list = await getNotifications(ctx);
  const unread = list.filter((n) => !n.is_read).length;

  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread > 0 ? `${unread} unread` : "You are all caught up"}
        actions={unread > 0 ? <InlineAction variant="secondary" size="md" label="Mark all as read" action={markAllReadAction} /> : undefined}
      />
      {list.length === 0 ? (
        <EmptyState title="No notifications yet" description="You will be alerted about budgets, low stock, overdue payments, upcoming bills, unusual spending and monthly summaries." />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {list.map((n) => {
              const [Icon, tone] = ICONS[n.kind] ?? [Bell, "bg-slate-100 text-slate-600"];
              return (
                <li key={n.id} className={cn("flex items-start gap-4 p-4", !n.is_read && "bg-brand-soft/30")}>
                  <span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tone)}><Icon className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm text-slate-900", !n.is_read && "font-semibold")}>{n.title}</p>
                    {n.body && <p className="mt-0.5 text-sm text-slate-600">{n.body}</p>}
                    <p className="mt-1 text-xs text-slate-400">{formatDate(n.created_at.slice(0, 10))}</p>
                  </div>
                  {!n.is_read && <InlineAction variant="ghost" label="Mark read" action={markReadAction.bind(null, n.id)} />}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
