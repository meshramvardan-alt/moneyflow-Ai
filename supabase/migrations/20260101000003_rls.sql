-- MoneyFlow AI :: Row Level Security
-- Rule of thumb:
--   * members (owner + employee) can read everything in their business
--   * members can create/update day-to-day records (transactions, customers, products...)
--   * only the owner can delete records and manage the business / members
--   * invoices, payments and stock are written ONLY through the SECURITY DEFINER functions
--     (create_invoice, record_payment, adjust_stock, ...) so totals can never be forged.

alter table profiles               enable row level security;
alter table businesses             enable row level security;
alter table business_members       enable row level security;
alter table accounts               enable row level security;
alter table categories             enable row level security;
alter table customers              enable row level security;
alter table suppliers              enable row level security;
alter table products               enable row level security;
alter table invoice_counters       enable row level security;
alter table invoices               enable row level security;
alter table invoice_items          enable row level security;
alter table inventory_movements    enable row level security;
alter table payment_records        enable row level security;
alter table transactions           enable row level security;
alter table budgets                enable row level security;
alter table savings_goals          enable row level security;
alter table recurring_transactions enable row level security;
alter table notifications          enable row level security;
alter table audit_logs             enable row level security;

-- profiles
create policy profiles_select on profiles for select to authenticated
  using (id = auth.uid() or shares_business_with(id));
create policy profiles_update on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- businesses (created through create_business(); owner may edit/delete)
create policy businesses_select on businesses for select to authenticated using (is_member(id));
create policy businesses_update on businesses for update to authenticated
  using (is_owner(id)) with check (is_owner(id) and owner_id = auth.uid());
create policy businesses_delete on businesses for delete to authenticated
  using (is_owner(id) and type = 'business');

-- members
create policy members_select on business_members for select to authenticated using (is_member(business_id));
create policy members_delete on business_members for delete to authenticated
  using (is_owner(business_id) and role <> 'owner');

-- generic business-scoped tables: members read/insert/update, owner deletes
do $$
declare t text;
begin
  foreach t in array array[
    'accounts','categories','customers','suppliers','products',
    'budgets','savings_goals','recurring_transactions'
  ] loop
    execute format('create policy %I on %I for select to authenticated using (is_member(business_id))', t || '_select', t);
    execute format('create policy %I on %I for insert to authenticated with check (is_member(business_id))', t || '_insert', t);
    execute format('create policy %I on %I for update to authenticated using (is_member(business_id)) with check (is_member(business_id))', t || '_update', t);
    execute format('create policy %I on %I for delete to authenticated using (is_owner(business_id))', t || '_delete', t);
  end loop;
end $$;

-- transactions: payment-generated rows (payment_record_id) and invoice links cannot be forged by clients
create policy transactions_select on transactions for select to authenticated using (is_member(business_id));
create policy transactions_insert on transactions for insert to authenticated
  with check (is_member(business_id) and invoice_id is null and payment_record_id is null);
create policy transactions_update on transactions for update to authenticated
  using (is_member(business_id) and payment_record_id is null)
  with check (is_member(business_id) and payment_record_id is null and invoice_id is null);
create policy transactions_delete on transactions for delete to authenticated
  using (is_owner(business_id) and payment_record_id is null);

-- read-only for clients (written by SECURITY DEFINER functions)
create policy invoices_select on invoices for select to authenticated using (is_member(business_id));
create policy invoice_items_select on invoice_items for select to authenticated using (is_member(business_id));
create policy payment_records_select on payment_records for select to authenticated using (is_member(business_id));
create policy inventory_movements_select on inventory_movements for select to authenticated using (is_member(business_id));

-- notifications: shared ones (user_id null) or addressed to me
create policy notifications_select on notifications for select to authenticated
  using (is_member(business_id) and (user_id is null or user_id = auth.uid()));
create policy notifications_insert on notifications for insert to authenticated
  with check (is_member(business_id) and (user_id is null or user_id = auth.uid()));
create policy notifications_update on notifications for update to authenticated
  using (is_member(business_id) and (user_id is null or user_id = auth.uid()))
  with check (is_member(business_id));

-- audit log: owner can read; nobody can write directly
create policy audit_logs_select on audit_logs for select to authenticated using (is_owner(business_id));

-- ---------- privileges ----------
revoke all on function create_business(text, text, text) from public, anon;
revoke all on function add_member_by_email(uuid, text, member_role) from public, anon;
revoke all on function adjust_stock(uuid, numeric, movement_type, text) from public, anon;
revoke all on function record_payment(uuid, bigint, payment_method, uuid, date, text) from public, anon;
revoke all on function delete_payment(uuid) from public, anon;
revoke all on function create_invoice(invoice_kind, uuid, uuid, date, date, jsonb, bigint, payment_method, uuid, text) from public, anon;
revoke all on function void_invoice(uuid) from public, anon;
revoke all on function run_due_recurring(uuid) from public, anon;
revoke all on function next_invoice_number(uuid, invoice_kind) from public, anon, authenticated;
revoke all on function seed_business_defaults(uuid, business_type) from public, anon, authenticated;

grant execute on function create_business(text, text, text) to authenticated;
grant execute on function add_member_by_email(uuid, text, member_role) to authenticated;
grant execute on function adjust_stock(uuid, numeric, movement_type, text) to authenticated;
grant execute on function record_payment(uuid, bigint, payment_method, uuid, date, text) to authenticated;
grant execute on function delete_payment(uuid) to authenticated;
grant execute on function create_invoice(invoice_kind, uuid, uuid, date, date, jsonb, bigint, payment_method, uuid, text) to authenticated;
grant execute on function void_invoice(uuid) to authenticated;
grant execute on function run_due_recurring(uuid) to authenticated;
