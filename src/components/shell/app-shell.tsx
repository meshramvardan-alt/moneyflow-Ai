"use client";

import * as React from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { AppNav } from "./app-nav";

/** Responsive shell: fixed navy sidebar on desktop, slide-over drawer on mobile. */
export function AppShell({
  type,
  unread,
  switcher,
  userMenu,
  children,
}: {
  type: "personal" | "business";
  unread: number;
  switcher: React.ReactNode;
  userMenu: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-900">
      <div className="flex h-16 shrink-0 items-center px-5">
        <Logo dark href="/dashboard" />
      </div>
      <div className="px-3 pb-4">{switcher}</div>
      <div className="flex-1 overflow-y-auto">
        <AppNav type={type} unread={unread} onNavigate={() => setOpen(false)} />
      </div>
      <div className="border-t border-white/10 p-3">{userMenu}</div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl">
            {sidebar}
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
          <button type="button" aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-700 hover:bg-slate-100">
            <Menu className="h-5 w-5" />
          </button>
          <Logo href="/dashboard" />
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
