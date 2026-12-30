export function SetupNeeded() {
  return (
    <div className="space-y-3 text-sm text-slate-700">
      <h2 className="text-lg font-semibold">Connect Supabase to continue</h2>
      <p>
        This app needs a Supabase project for the database and sign-in. Copy <code className="rounded bg-slate-100 px-1">.env.example</code> to{" "}
        <code className="rounded bg-slate-100 px-1">.env.local</code>, fill in your project URL and anon key, then restart{" "}
        <code className="rounded bg-slate-100 px-1">npm run dev</code>.
      </p>
      <p>
        Then run the SQL files in <code className="rounded bg-slate-100 px-1">supabase/migrations</code>. Full steps are in the README.
      </p>
    </div>
  );
}
