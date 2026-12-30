-- MoneyFlow AI :: helper functions, business logic RPCs and triggers.
-- Every multi-record financial operation runs inside ONE function = ONE database transaction.

-- ---------- generic helpers ----------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from business_members where business_id = b and user_id = auth.uid()
  );
$$;

create or replace function is_owner(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from business_members
    where business_id = b and user_id = auth.uid() and role = 'owner'
  );
$$;

-- users who share at least one business (used so members can see each other's name)
create or replace function shares_business_with(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from business_members a
    join business_members b on a.business_id = b.business_id
    where a.user_id = auth.uid() and b.user_id = p
  );
$$;

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','businesses','accounts','categories','customers','suppliers','products',
    'invoices','transactions','budgets','savings_goals','recurring_transactions'
  ] loop
    execute format(
      'create trigger %I before update on %I for each row execute function set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end $$;

-- ---------- audit logging ----------
create or replace function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb;
  biz uuid;
begin
  if tg_op = 'DELETE' then rec := to_jsonb(old); else rec := to_jsonb(new); end if;
  if tg_table_name = 'businesses' then
    biz := (rec ->> 'id')::uuid;
  else
    biz := (rec ->> 'business_id')::uuid;
  end if;
  insert into audit_logs (business_id, user_id, table_name, record_id, action, old_data, new_data)
  values (
    biz, auth.uid(), tg_table_name, (rec ->> 'id')::uuid, tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'businesses','business_members','accounts','transactions','invoices','payment_records',
    'products','inventory_movements','customers','suppliers','budgets','savings_goals',
    'recurring_transactions'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on %I for each row execute function audit_row()',
      t || '_audit', t);
  end loop;
end $$;

-- ---------- defaults for a new business ----------
create or replace function seed_business_defaults(b uuid, t business_type) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into accounts (business_id, name, type) values
    (b, 'Cash in hand', 'cash'),
    (b, 'Bank account', 'bank');

  if t = 'personal' then
    insert into categories (business_id, name, kind) values
      (b, 'Salary', 'income'), (b, 'Business income', 'income'), (b, 'Gift', 'income'),
      (b, 'Interest', 'income'), (b, 'Other income', 'income'),
      (b, 'Food', 'expense'), (b, 'Rent', 'expense'), (b, 'Transport', 'expense'),
      (b, 'Utilities', 'expense'), (b, 'Shopping', 'expense'), (b, 'Health', 'expense'),
      (b, 'Entertainment', 'expense'), (b, 'Education', 'expense'),
      (b, 'Subscriptions', 'expense'), (b, 'Other expenses', 'expense');
  else
    insert into categories (business_id, name, kind, is_inventory) values
      (b, 'Sales', 'income', false), (b, 'Services', 'income', false),
      (b, 'Other income', 'income', false),
      (b, 'Rent', 'expense', false), (b, 'Electricity', 'expense', false),
      (b, 'Employee salaries', 'expense', false), (b, 'Inventory purchases', 'expense', true),
      (b, 'Transportation', 'expense', false), (b, 'Maintenance', 'expense', false),
      (b, 'Marketing', 'expense', false), (b, 'Other expenses', 'expense', false);
  end if;
end $$;

create or replace function businesses_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into business_members (business_id, user_id, role) values (new.id, new.owner_id, 'owner');
  perform seed_business_defaults(new.id, new.type);
  return new;
end $$;

create trigger businesses_after_insert_trg
  after insert on businesses for each row execute function businesses_after_insert();

-- ---------- sign-up: profile + personal workspace ----------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  full_name text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
begin
  insert into profiles (id, email, full_name) values (new.id, new.email, full_name);
  insert into businesses (name, type, owner_id) values ('Personal', 'personal', new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function handle_new_user();

create or replace function create_business(p_name text, p_gstin text default null, p_address text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  if p_name is null or length(trim(p_name)) = 0 then raise exception 'Business name is required'; end if;
  insert into businesses (name, type, owner_id, gstin, address)
  values (trim(p_name), 'business', auth.uid(), nullif(trim(p_gstin), ''), nullif(trim(p_address), ''))
  returning id into new_id;
  return new_id;
end $$;

create or replace function add_member_by_email(p_business uuid, p_email text, p_role member_role default 'employee')
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid; mid uuid;
begin
  if not is_owner(p_business) then raise exception 'Only the owner can add members' using errcode = '42501'; end if;
  select id into uid from profiles where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No MoneyFlow user with that email. Ask them to register first.'; end if;
  insert into business_members (business_id, user_id, role) values (p_business, uid, p_role)
  on conflict (business_id, user_id) do update set role = excluded.role
  returning id into mid;
  return mid;
end $$;

-- ---------- products & stock ----------
create or replace function products_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.stock_qty := 0;               -- opening stock must go through inventory_movements
  elsif new.stock_qty <> old.stock_qty and pg_trigger_depth() = 1 then
    raise exception 'stock_qty is managed by inventory movements';
  end if;
  return new;
end $$;

create trigger products_guard_trg
  before insert or update on products for each row execute function products_guard();

create or replace function apply_inventory_movement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update products set stock_qty = stock_qty + new.quantity where id = new.product_id;
  return new;
end $$;

create trigger inventory_movements_apply
  after insert on inventory_movements for each row execute function apply_inventory_movement();

create or replace function adjust_stock(
  p_product uuid, p_quantity numeric, p_type movement_type default 'adjustment', p_note text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare prod products%rowtype; mid uuid;
begin
  select * into prod from products where id = p_product for update;
  if not found then raise exception 'Product not found'; end if;
  if not is_member(prod.business_id) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if prod.is_service then raise exception 'Services do not have stock'; end if;
  if p_quantity is null or p_quantity = 0 then raise exception 'Quantity must not be zero'; end if;
  if prod.stock_qty + p_quantity < 0 then
    raise exception 'Insufficient stock for %: have %, change %', prod.name, prod.stock_qty, p_quantity;
  end if;
  insert into inventory_movements (business_id, product_id, type, quantity, unit_cost_paise, note, created_by)
  values (prod.business_id, p_product, p_type, p_quantity, prod.purchase_price_paise, p_note, auth.uid())
  returning id into mid;
  return mid;
end $$;

-- ---------- transaction integrity ----------
create or replace function transactions_validate() returns trigger
language plpgsql security definer set search_path = public as $$
declare ckind category_kind;
begin
  -- block edits of payment-generated rows except harmless text fields
  if tg_op = 'UPDATE' and old.payment_record_id is not null
     and coalesce(current_setting('app.bypass_payment_lock', true), '') <> '1' then
    if new.amount_paise <> old.amount_paise or new.type <> old.type
       or new.account_id <> old.account_id or new.occurred_on <> old.occurred_on then
      raise exception 'This entry was created by an invoice payment and cannot be changed here';
    end if;
  end if;

  if not exists (select 1 from accounts where id = new.account_id and business_id = new.business_id) then
    raise exception 'Account does not belong to this business';
  end if;
  if new.to_account_id is not null
     and not exists (select 1 from accounts where id = new.to_account_id and business_id = new.business_id) then
    raise exception 'Target account does not belong to this business';
  end if;
  if new.customer_id is not null
     and not exists (select 1 from customers where id = new.customer_id and business_id = new.business_id) then
    raise exception 'Customer does not belong to this business';
  end if;
  if new.supplier_id is not null
     and not exists (select 1 from suppliers where id = new.supplier_id and business_id = new.business_id) then
    raise exception 'Supplier does not belong to this business';
  end if;
  if new.category_id is not null then
    select kind into ckind from categories where id = new.category_id and business_id = new.business_id;
    if ckind is null then raise exception 'Category does not belong to this business'; end if;
    if new.type = 'transfer' then raise exception 'Transfers cannot have a category'; end if;
    if new.type = 'income' and ckind <> 'income' then raise exception 'Income needs an income category'; end if;
    if new.type in ('expense', 'refund') and ckind <> 'expense' then
      raise exception 'Expenses and refunds need an expense category';
    end if;
  end if;
  return new;
end $$;

create trigger transactions_validate_trg
  before insert or update on transactions for each row execute function transactions_validate();

create or replace function transactions_block_delete() returns trigger
language plpgsql as $$
begin
  if old.payment_record_id is not null
     and coalesce(current_setting('app.bypass_payment_lock', true), '') <> '1' then
    raise exception 'This entry belongs to an invoice payment. Delete the payment instead.';
  end if;
  return old;
end $$;

create trigger transactions_block_delete_trg
  before delete on transactions for each row execute function transactions_block_delete();

-- ---------- invoice numbering ----------
create or replace function next_invoice_number(b uuid, k invoice_kind) returns text
language plpgsql security definer set search_path = public as $$
declare seq integer;
begin
  insert into invoice_counters (business_id, kind, last_value) values (b, k, 1)
  on conflict (business_id, kind) do update set last_value = invoice_counters.last_value + 1
  returning last_value into seq;
  return (case when k = 'sale' then 'INV-' else 'BILL-' end) || lpad(seq::text, 5, '0');
end $$;

-- ---------- payments ----------
create or replace function record_payment(
  p_invoice uuid, p_amount bigint, p_method payment_method, p_account uuid,
  p_paid_on date default current_date, p_note text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  inv invoices%rowtype;
  pr_id uuid;
  cat uuid;
  outstanding bigint;
begin
  select * into inv from invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found'; end if;
  if not is_member(inv.business_id) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if inv.status = 'void' then raise exception 'Invoice is void'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Payment must be greater than zero'; end if;
  outstanding := inv.total_paise - inv.paid_paise;
  if p_amount > outstanding then
    raise exception 'Payment % exceeds outstanding balance %', p_amount, outstanding;
  end if;
  if not exists (select 1 from accounts where id = p_account and business_id = inv.business_id) then
    raise exception 'Invalid account';
  end if;

  insert into payment_records (business_id, invoice_id, amount_paise, method, paid_on, note, created_by)
  values (inv.business_id, inv.id, p_amount, p_method, coalesce(p_paid_on, current_date), p_note, auth.uid())
  returning id into pr_id;

  if inv.kind = 'sale' then
    select id into cat from categories
      where business_id = inv.business_id and kind = 'income' and name = 'Sales' limit 1;
  else
    select id into cat from categories
      where business_id = inv.business_id and kind = 'expense' and is_inventory limit 1;
  end if;

  insert into transactions (
    business_id, account_id, category_id, type, amount_paise, payment_method, occurred_on,
    description, customer_id, supplier_id, invoice_id, payment_record_id, created_by
  ) values (
    inv.business_id, p_account, cat,
    case when inv.kind = 'sale' then 'income'::txn_type else 'expense'::txn_type end,
    p_amount, p_method, coalesce(p_paid_on, current_date),
    (case when inv.kind = 'sale' then 'Payment received for ' else 'Payment made for ' end) || inv.number,
    inv.customer_id, inv.supplier_id, inv.id, pr_id, auth.uid()
  );

  update invoices
     set paid_paise = paid_paise + p_amount,
         status = case when paid_paise + p_amount >= total_paise then 'paid'::invoice_status
                       else 'partial'::invoice_status end
   where id = inv.id;
  return pr_id;
end $$;

create or replace function delete_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pr payment_records%rowtype;
begin
  select * into pr from payment_records where id = p_payment for update;
  if not found then raise exception 'Payment not found'; end if;
  if not is_owner(pr.business_id) then raise exception 'Only the owner can delete payments' using errcode = '42501'; end if;
  perform set_config('app.bypass_payment_lock', '1', true);
  delete from transactions where payment_record_id = pr.id;
  delete from payment_records where id = pr.id;
  update invoices
     set paid_paise = paid_paise - pr.amount_paise,
         status = case when paid_paise - pr.amount_paise <= 0 then 'unpaid'::invoice_status
                       else 'partial'::invoice_status end
   where id = pr.invoice_id and status <> 'void';
  perform set_config('app.bypass_payment_lock', '', true);
end $$;

-- ---------- sales and purchases ----------
-- p_items: [{product_id?, description?, quantity, unit_price_paise?, gst_rate?}]
create or replace function create_invoice(
  p_kind invoice_kind, p_business uuid, p_party uuid, p_issue_date date, p_due_date date,
  p_items jsonb, p_paid_paise bigint, p_method payment_method, p_account uuid, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  item jsonb; prod products%rowtype;
  qty numeric; price bigint; rate numeric; cost bigint; descr text;
  ln_sub bigint; ln_gst bigint; sub bigint := 0; gst bigint := 0;
  inv_id uuid; num text;
begin
  if not is_member(p_business) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one line item';
  end if;
  if p_party is not null then
    if p_kind = 'sale' and not exists (select 1 from customers where id = p_party and business_id = p_business) then
      raise exception 'Customer does not belong to this business';
    end if;
    if p_kind = 'purchase' and not exists (select 1 from suppliers where id = p_party and business_id = p_business) then
      raise exception 'Supplier does not belong to this business';
    end if;
  end if;
  if p_kind = 'purchase' and p_party is null then raise exception 'Choose a supplier'; end if;
  if coalesce(p_paid_paise, 0) < 0 then raise exception 'Paid amount cannot be negative'; end if;
  if coalesce(p_paid_paise, 0) > 0 and p_account is null then raise exception 'Choose an account for the payment'; end if;

  num := next_invoice_number(p_business, p_kind);
  insert into invoices (business_id, kind, number, customer_id, supplier_id, issue_date, due_date, notes, created_by)
  values (
    p_business, p_kind, num,
    case when p_kind = 'sale' then p_party end,
    case when p_kind = 'purchase' then p_party end,
    coalesce(p_issue_date, current_date), p_due_date, p_notes, auth.uid()
  ) returning id into inv_id;

  for item in select * from jsonb_array_elements(p_items) loop
    qty := (item ->> 'quantity')::numeric;
    if qty is null or qty <= 0 then raise exception 'Quantity must be greater than zero'; end if;
    prod := null;

    if nullif(item ->> 'product_id', '') is not null then
      select * into prod from products
        where id = (item ->> 'product_id')::uuid and business_id = p_business for update;
      if not found then raise exception 'Product not found in this business'; end if;
      descr := coalesce(nullif(item ->> 'description', ''), prod.name);
      price := coalesce((item ->> 'unit_price_paise')::bigint,
                        case when p_kind = 'sale' then prod.selling_price_paise else prod.purchase_price_paise end);
      rate := coalesce((item ->> 'gst_rate')::numeric, prod.gst_rate);
    else
      descr := nullif(trim(item ->> 'description'), '');
      if descr is null then raise exception 'Each line needs a product or a description'; end if;
      price := (item ->> 'unit_price_paise')::bigint;
      rate := coalesce((item ->> 'gst_rate')::numeric, 0);
    end if;
    if price is null or price < 0 then raise exception 'Invalid price for %', descr; end if;

    cost := 0;
    if prod.id is not null and not prod.is_service then
      if p_kind = 'sale' then
        if prod.stock_qty < qty then
          raise exception 'Insufficient stock for %: have %, need %', prod.name, prod.stock_qty, qty;
        end if;
        cost := prod.purchase_price_paise;
        insert into inventory_movements (business_id, product_id, type, quantity, unit_cost_paise, invoice_id, created_by)
        values (p_business, prod.id, 'sale', -qty, cost, inv_id, auth.uid());
      else
        cost := price;
        insert into inventory_movements (business_id, product_id, type, quantity, unit_cost_paise, invoice_id, created_by)
        values (p_business, prod.id, 'purchase', qty, cost, inv_id, auth.uid());
        update products set purchase_price_paise = price where id = prod.id;
      end if;
    elsif p_kind = 'purchase' then
      cost := price;
    end if;

    ln_sub := round(qty * price)::bigint;
    ln_gst := round(ln_sub * rate / 100)::bigint;
    sub := sub + ln_sub;
    gst := gst + ln_gst;

    insert into invoice_items (invoice_id, business_id, product_id, description, quantity,
                               unit_price_paise, unit_cost_paise, gst_rate, line_subtotal_paise, line_gst_paise)
    values (inv_id, p_business, prod.id, descr, qty, price, cost, rate, ln_sub, ln_gst);
  end loop;

  update invoices set subtotal_paise = sub, gst_paise = gst, total_paise = sub + gst where id = inv_id;

  if coalesce(p_paid_paise, 0) > 0 then
    perform record_payment(inv_id, p_paid_paise, coalesce(p_method, 'cash'), p_account,
                           coalesce(p_issue_date, current_date), null);
  end if;
  return inv_id;
end $$;

create or replace function void_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare inv invoices%rowtype; it record;
begin
  select * into inv from invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found'; end if;
  if not is_owner(inv.business_id) then raise exception 'Only the owner can void invoices' using errcode = '42501'; end if;
  if inv.status = 'void' then raise exception 'Invoice is already void'; end if;
  if inv.paid_paise > 0 then raise exception 'Delete the payments on this invoice before voiding it'; end if;

  for it in
    select ii.product_id, ii.quantity, ii.unit_cost_paise
    from invoice_items ii join products p on p.id = ii.product_id
    where ii.invoice_id = inv.id and not p.is_service
  loop
    insert into inventory_movements (business_id, product_id, type, quantity, unit_cost_paise, invoice_id, note, created_by)
    values (inv.business_id, it.product_id,
            case when inv.kind = 'sale' then 'return'::movement_type else 'adjustment'::movement_type end,
            case when inv.kind = 'sale' then it.quantity else -it.quantity end,
            it.unit_cost_paise, inv.id, 'Voided ' || inv.number, auth.uid());
  end loop;
  update invoices set status = 'void' where id = inv.id;
end $$;

-- ---------- recurring transactions ----------
create or replace function run_due_recurring(p_business uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare r recurring_transactions%rowtype; nxt date; made integer := 0; guard integer;
begin
  if not is_member(p_business) then raise exception 'Not authorized' using errcode = '42501'; end if;
  for r in
    select * from recurring_transactions
    where business_id = p_business and is_active and next_run_on <= current_date for update
  loop
    guard := 0;
    nxt := r.next_run_on;
    while nxt <= current_date and (r.end_on is null or nxt <= r.end_on) and guard < 400 loop
      insert into transactions (business_id, account_id, category_id, type, amount_paise,
                                payment_method, occurred_on, description, recurring_id, created_by)
      values (r.business_id, r.account_id, r.category_id, r.type, r.amount_paise,
              r.payment_method, nxt, r.description, r.id, auth.uid());
      made := made + 1;
      guard := guard + 1;
      nxt := case r.frequency
        when 'daily'   then nxt + 1
        when 'weekly'  then nxt + 7
        when 'monthly' then (nxt + interval '1 month')::date
        else (nxt + interval '1 year')::date
      end;
    end loop;
    update recurring_transactions
       set next_run_on = nxt,
           is_active = (r.end_on is null or nxt <= r.end_on)
     where id = r.id;
  end loop;
  return made;
end $$;

-- ---------- derived views (RLS applies through security_invoker) ----------
create or replace view account_balances with (security_invoker = true) as
select
  a.id as account_id,
  a.business_id,
  a.name,
  a.type,
  a.is_archived,
  a.opening_balance_paise,
  (a.opening_balance_paise + coalesce(sum(
    case
      when t.account_id = a.id and t.type in ('income', 'refund') then t.amount_paise
      when t.account_id = a.id and t.type in ('expense', 'transfer') then -t.amount_paise
      when t.to_account_id = a.id and t.type = 'transfer' then t.amount_paise
      else 0
    end), 0))::bigint as balance_paise
from accounts a
left join transactions t on (t.account_id = a.id or t.to_account_id = a.id)
group by a.id;
