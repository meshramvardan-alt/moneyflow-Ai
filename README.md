# MoneyFlow AI

Financial management for individuals and small businesses (grocery shops, cafés, bakeries, retail, freelancers). Track income, expenses, cash flow, savings, sales, GST, customers, suppliers, inventory and real profit, and ask an AI assistant questions that it answers from your own books.

Built with **Next.js 15 (App Router) + TypeScript, Tailwind CSS, Supabase (PostgreSQL, Auth, Row Level Security), Recharts, Zod, Lucide, OpenAI**. Deploys to **Vercel**. Currency is **INR**.

---

## What is included

| Area | Features |
|---|---|
| Auth | Register, login, logout, forgot/reset password, profile, change password |
| Workspaces | A personal workspace per user plus any number of businesses; **owner** and **employee** roles; add team members by email |
| Dashboard | Balance, income, expenses, net profit/savings, pending customer and supplier payments, monthly savings, month-vs-month, income-vs-expense chart, cash-flow chart, category pie, top categories, recent transactions, activity timeline; date filters (today / week / month / last month / custom) |
| Transactions | Add, edit, delete, search, filter, categories, notes; types income / expense / transfer / refund; cash, UPI, bank transfer, credit and debit card |
| Personal finance | Monthly budgets with warnings, savings goals, recurring bills and subscriptions (auto-posted on the due date), spending analysis, financial-health overview, next-month savings estimate |
| Business | Sales with GST, invoices, part-payments, customers, suppliers and supplier bills, expenses, inventory with automatic stock updates and low-stock alerts, profit and loss |
| Reports | Daily, weekly, monthly, annual, P&L, cash flow, expense breakdown, sales; export **CSV, Excel, PDF** |
| Notifications | Budget warning/exceeded, low stock, overdue customer payments, upcoming recurring bills, unusual spending, monthly summary |
| AI assistant | OpenAI tool-calling over your real data; it never invents numbers |
| Security | RLS on every table, server-side validation, audit log, no service-role key, secrets server-side only |

## Pages

`/` landing · `/register` · `/login` · `/forgot-password` · `/reset-password` · `/dashboard` · `/transactions` · `/transactions/new` · `/personal` · `/business` · `/sales` · `/expenses` · `/customers` · `/suppliers` · `/inventory` · `/reports` · `/assistant` · `/settings` · `/profile` · `/notifications` (+ detail pages for invoices, customers, suppliers, products and transactions)

---

## Local setup

### 1. Prerequisites
Node.js 20+ and a free [Supabase](https://supabase.com) account. An OpenAI API key is optional (only the assistant needs it).

### 2. Install
```bash
npm install
cp .env.example .env.local
```

### 3. Create the Supabase project
1. In Supabase create a new project.
2. **Project Settings → API**: copy the *Project URL* and the *anon public* key into `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
3. **SQL Editor → New query**: paste the contents of `supabase/all_migrations.sql` and run it. (It is the four files in `supabase/migrations/` joined in order. Regenerate it any time with `npm run db:bundle`. If you use the Supabase CLI instead: `supabase link` then `supabase db push`.)
4. **Authentication → URL Configuration**: set *Site URL* to `http://localhost:3000` and add `http://localhost:3000/auth/callback` to *Redirect URLs*. For production add your real domain too.
5. **Authentication → Providers → Email**: for quick local testing you may turn off *Confirm email* so sign-up logs you in immediately. Keep it **on** in production (the app handles both).

### 4. (Optional) OpenAI
Put your key in `.env.local` as `OPENAI_API_KEY`. `OPENAI_MODEL` defaults to `gpt-4o-mini`. Without a key the assistant page shows a friendly "not configured" message and everything else works.

### 5. Run
```bash
npm run dev          # http://localhost:3000
```

### Useful scripts
| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | All tests (see below) |
| `npm run typecheck` | TypeScript check |
| `npm run db:bundle` | Rebuild `supabase/all_migrations.sql` |

---

## Tests

`npm test` runs 79 tests:

- **Database tests** run the real SQL migrations in an in-memory PostgreSQL (PGlite) with RLS switched on and act as different signed-in users. They cover sign-up bootstrap, **business isolation** (another user sees, edits and deletes nothing), owner vs employee permissions, transaction validation and audit logging, account balances with transfers and refunds, GST invoices, stock going up and down, insufficient-stock rollback, customer and supplier outstanding balances, overpayment protection, forged-write protection, voiding, recurring transactions, savings goals and profit calculations.
- **Money and finance unit tests** cover paise parsing (no floating point), Indian formatting, GST rounding, income/expense totals, budgets, savings forecast, unusual spending, outstanding balances, inventory value and profit and loss.
- **Report, export and validation tests** cover every report type, CSV/Excel/PDF output, spreadsheet formula-injection protection and all input schemas.

> Not covered by automated tests: the browser UI itself and live calls to Supabase Auth and OpenAI. Those need real credentials, so please click through the main flows once after setup (register → add transaction → create business → record sale → run a report).

---

## How the money works

- **All amounts are integer paise** (`bigint` in PostgreSQL, integers in TypeScript). Text like `1,234.50` is parsed as a string, never multiplied as a float. GST uses integer maths with round-half-up, identical in SQL and TypeScript (tested against each other).
- **Revenue** is counted when a sale is made (excluding GST), whether or not it is paid.
- **Cash received** counts only money that actually came in. **Unpaid invoices are never cash.** Customers' pending amounts and your supplier payables are shown separately.
- **Gross profit** = revenue − cost of goods sold (quantity × the cost price saved on the invoice line at the time of sale).
- **Net profit** = gross profit − operating expenses.
- Buying stock is **not** an expense; it becomes cost of goods when the goods are sold (inventory categories are excluded from operating expenses).
- **Refund** = money coming back to you for an earlier expense (for example a returned purchase). It reduces expenses. **Transfers** move money between your own accounts and are neither income nor expense.

## Architecture and security

- **One isolation model.** Everything belongs to a `business`. Your personal money is just a workspace of type `personal`. Every table has `business_id`, and RLS policies allow access only through the `business_members` table.
- **Roles.** Owners can do everything. Employees can record transactions, sales and stock but cannot delete records, change settings, void invoices or add members (enforced in RLS and in the SQL functions, not just the UI).
- **Money-moving writes happen inside database functions** (`create_invoice`, `record_payment`, `delete_payment`, `void_invoice`, `adjust_stock`, `add_to_goal`, `run_due_recurring`). Each is one database transaction, so a failed sale leaves no half-written stock or payment rows. Clients cannot write invoices, payments, stock movements or `stock_qty` directly (RLS and triggers block it).
- **No service-role key.** Every query runs as the signed-in user with the public anon key, so RLS always applies.
- **Server-side validation** with Zod on every form; text is trimmed and control characters stripped; React escapes all output; CSV/Excel exports neutralise formula injection.
- **Audit log.** Inserts, updates and deletes of important tables are written to `audit_logs` (owners can read them).
- **AI safety.** The model gets only tools that run tested code on the signed-in user's current business (the business id never comes from the model). Free-text fields are never sent to it, and it is told to quote figures exactly and say so when data is missing. Rate limited to 20 questions a minute per user.

## Deploy to Vercel

1. Push the project to GitHub and import it in Vercel (framework: Next.js, no extra settings).
2. Add environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` (your production URL), `OPENAI_API_KEY`, optionally `OPENAI_MODEL`.
3. In Supabase **Authentication → URL Configuration** set the production *Site URL* and add `https://your-domain/auth/callback` to *Redirect URLs*.
4. Deploy. Set up Supabase backups and consider a custom SMTP provider for reliable auth emails.

## Known limits (good next steps before charging customers)

- Dashboards and reports read up to 5,000 transactions per query. For very busy shops move the aggregations into SQL views or RPCs.
- The assistant rate limiter is in memory (per server instance). Use Redis or Upstash when running many instances.
- Recurring items advance with the calendar month (a payment on the 31st moves to the 28th/30th after a short month).
- No subscription billing, payment gateway, bank import, multi-currency, or e-invoicing yet.
- This is accounting-style tracking, not a certified GST filing tool. Have an accountant review before relying on it for tax returns.

## Project layout

```
src/app/            routes: (auth) pages, (app) pages, /api/assistant, /reports/export, /auth/callback
src/components/     UI kit, forms, charts, app shell
src/lib/money.ts    paise parsing, formatting, GST maths
src/lib/finance.ts  all calculations (pure, tested)
src/lib/reports.ts  report builders;  export.ts CSV / Excel / PDF
src/lib/actions/    server actions (validated, permission-checked)
src/lib/ai/         assistant tools
supabase/migrations SQL schema, functions/triggers, RLS, goals
tests/              database, finance, money, reports, validation tests
```
