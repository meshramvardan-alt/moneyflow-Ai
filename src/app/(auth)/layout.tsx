import { Logo } from "@/components/logo";
import { hasSupabaseEnv } from "@/lib/env";
import { SetupNeeded } from "@/components/setup-needed";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-10">
      <Logo className="mb-8 text-lg" />
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-card">
        {hasSupabaseEnv() ? children : <SetupNeeded />}
      </div>
    </main>
  );
}
