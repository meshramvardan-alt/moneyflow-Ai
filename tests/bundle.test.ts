import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const migrations = path.join(root, "supabase/migrations");

describe("supabase/all_migrations.sql (the file you paste into the Supabase SQL editor)", () => {
  it("is up to date with the individual migration files", () => {
    const expected = fs
      .readdirSync(migrations)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => `-- ===== ${f} =====\n${fs.readFileSync(path.join(migrations, f), "utf8")}`)
      .join("\n\n");
    expect(fs.readFileSync(path.join(root, "supabase/all_migrations.sql"), "utf8")).toBe(expected);
  });

  it("applies cleanly as one script and creates every required table", async () => {
    const db = new PGlite();
    await db.exec(`
      create schema auth;
      create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create role anon nologin; create role authenticated nologin;
    `);
    await db.exec(fs.readFileSync(path.join(root, "supabase/all_migrations.sql"), "utf8"));

    const required = [
      "profiles", "businesses", "business_members", "accounts", "transactions", "categories", "budgets", "savings_goals",
      "customers", "suppliers", "invoices", "invoice_items", "products", "inventory_movements", "recurring_transactions",
      "payment_records", "notifications", "audit_logs",
    ];
    const res = await db.query<{ table_name: string }>(`select table_name from information_schema.tables where table_schema='public'`);
    const have = new Set(res.rows.map((r) => r.table_name));
    for (const t of required) expect(have.has(t), `missing table ${t}`).toBe(true);

    // every table must have RLS enabled
    const rls = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='public' and c.relkind='r'`,
    );
    for (const r of rls.rows) expect(r.relrowsecurity, `RLS off on ${r.relname}`).toBe(true);
  }, 60000);
});
