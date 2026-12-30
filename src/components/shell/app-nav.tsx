"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3, Bell, Boxes, LayoutDashboard, PiggyBank, PlusCircle, Receipt, Settings, ShoppingCart, Sparkles,
  Store, Truck, User, Users, ArrowLeftRight, Wallet, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Item { href: string; label: string; icon: LucideIcon }
interface Group { title: string; items: Item[] }

function groups(type: "personal" | "business"): Group[] {
  const g: Group[] = [
    {
      title: "Overview",
      items: [
        { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
        { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
        { href: "/transactions/new", label: "Add transaction", icon: PlusCircle },
      ],
    },
    { title: "Personal", items: [{ href: "/personal", label: "Personal finance", icon: PiggyBank }] },
  ];
  if (type === "business") {
    g.push({
      title: "Business",
      items: [
        { href: "/business", label: "Business dashboard", icon: Store },
        { href: "/sales", label: "Sales", icon: ShoppingCart },
        { href: "/expenses", label: "Expenses", icon: Receipt },
        { href: "/customers", label: "Customers", icon: Users },
        { href: "/suppliers", label: "Suppliers", icon: Truck },
        { href: "/inventory", label: "Inventory", icon: Boxes },
      ],
    });
  }
  g.push(
    {
      title: "Insights",
      items: [
        { href: "/reports", label: "Reports", icon: BarChart3 },
        { href: "/assistant", label: "AI assistant", icon: Sparkles },
      ],
    },
    {
      title: "Account",
      items: [
        { href: "/notifications", label: "Notifications", icon: Bell },
        { href: "/settings", label: "Settings", icon: Settings },
        { href: "/profile", label: "Profile", icon: User },
      ],
    },
  );
  return g;
}

export function AppNav({ type, unread, onNavigate }: { type: "personal" | "business"; unread: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/transactions" ? pathname === "/transactions" : pathname === href || pathname.startsWith(href + "/");

  return (
    <nav className="space-y-6 px-3 pb-6" aria-label="Main">
      {groups(type).map((group) => (
        <div key={group.title}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400/80">{group.title}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive(item.href) ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white",
                  )}
                >
                  <item.icon className={cn("h-4 w-4", isActive(item.href) ? "text-brand" : "text-slate-400")} />
                  <span className="flex-1">{item.label}</span>
                  {item.href === "/notifications" && unread > 0 && (
                    <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export { Wallet };
