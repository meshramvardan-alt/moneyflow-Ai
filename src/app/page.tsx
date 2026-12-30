import Link from "next/link";
import { BarChart3, Boxes, Receipt, ShieldCheck, Sparkles, Users, Wallet, PiggyBank } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

const features = [
  { icon: Wallet, title: "Know where your money goes", text: "Income, expenses, transfers and refunds across cash, UPI, cards and bank accounts, all in rupees." },
  { icon: Receipt, title: "Sales, GST and invoices", text: "Record sales in seconds, add GST automatically and see exactly who still owes you." },
  { icon: Boxes, title: "Inventory that updates itself", text: "Stock goes down when you sell and up when you buy. Low-stock alerts before you run out." },
  { icon: BarChart3, title: "Real profit, not guesses", text: "Revenue, cash received, expenses and outstanding payments are kept apart so profit is honest." },
  { icon: PiggyBank, title: "Budgets and savings goals", text: "Monthly limits with warnings, recurring bills, subscriptions and goal tracking." },
  { icon: Sparkles, title: "Ask your numbers anything", text: "\"How much do customers owe me?\" The AI answers from your own books and never makes numbers up." },
];

export default function Landing() {
  return (
    <div className="bg-white">
      <header className="border-b border-slate-100">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost"><Link href="/login">Sign in</Link></Button>
            <Button asChild><Link href="/register">Get started free</Link></Button>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden bg-navy-900 text-white">
        <div className="absolute inset-0 opacity-30" style={{ background: "radial-gradient(60% 60% at 80% 0%, #16a34a55, transparent)" }} />
        <div className="relative mx-auto max-w-6xl px-5 py-20 sm:py-28">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-200">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" /> Every business&apos;s books are kept private and separate
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight text-white sm:text-5xl">
            Simple money management for you and your shop.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-300">
            MoneyFlow AI tracks sales, expenses, customers, suppliers and stock, and tells you what you actually earned. Built for grocery
            stores, cafés, bakeries, freelancers and anyone who wants to stop guessing.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/register">Create your free account</Link></Button>
            <Button asChild size="lg" variant="secondary"><Link href="/login">Sign in</Link></Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-2xl font-semibold sm:text-3xl">Everything a small business needs, nothing it doesn&apos;t</h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card transition-shadow hover:shadow-md">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm text-slate-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20">
        <div className="flex flex-col items-start justify-between gap-5 rounded-2xl bg-navy-800 p-8 text-white sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-semibold text-white">Personal and business, in one login</h2>
            <p className="mt-1 text-slate-300">Keep your own budget and run several businesses, each with its own owner and employee access.</p>
          </div>
          <Button asChild size="lg"><Link href="/register"><Users className="h-4 w-4" /> Start now</Link></Button>
        </div>
      </section>

      <footer className="border-t border-slate-100 py-8 text-center text-sm text-slate-500">
        © {new Date().getFullYear()} MoneyFlow AI. Amounts are in Indian Rupees (INR).
      </footer>
    </div>
  );
}
