-- ===== 20260101000001_schema.sql =====
-- MoneyFlow AI :: core schema
-- All money is stored as BIGINT paise (1 INR = 100 paise). Never floats.

-- gen_random_uuid() is built in on PostgreSQL 13+ (Supabase runs 15+), no extension needed.

-- ---------- enums ----------
create type business_type    as enum ('personal', 'business');
create type member_role      as enum ('owner', 'employee');
create type txn_type         as enum ('income', 'expense', 'transfer', 'refund');
create type payment_method   as enum ('cash', 'upi', 'bank_transfer', 'credit_card', 'debit_card');
create type invoice_kind     as enum ('sale', 'purchase');
create type invoice_status   as enum ('unpaid', 'partial', 'paid', 'void');
create type account_type     as enum ('cash', 'bank', 'wallet', 'credit_card');
create type category_kind    as enum ('income', 'expense');
create type movement_type    as enum ('purchase', 'sale', 'adjustment', 'return', 'opening');
create type recurring_freq   as enum ('daily', 'weekly', 'monthly', 'yearly');

-- ---------- profiles ----------
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  phone       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------- businesses & membership ----------
create table businesses (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 120),
  type        business_type not null default 'business',
  owner_id    uuid not null references profiles(id) on delete restrict,
  currency    text not null default 'INR',
  gstin       text,
  address     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index businesses_owner_idx on businesses(owner_id);

create table business_members (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  user_id      uuid not null references profiles(id) on delete cascade,
  role         member_role not null default 'employee',
  created_at   timestamptz not null default now(),
  unique (business_id, user_id)
);
create index business_members_user_idx on business_members(user_id);

-- ---------- accounts & categories ----------
create table accounts (
  id                     uuid primary key default gen_random_uuid(),
  business_id            uuid not null references businesses(id) on delete cascade,
  name                   text not null check (length(trim(name)) > 0),
  type                   account_type not null default 'cash',
  opening_balance_paise  bigint not null default 0,
  is_archived            boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (business_id, name)
);
create index accounts_business_idx on accounts(business_id);

create table categories (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references businesses(id) on delete cascade,
  name          text not null check (length(trim(name)) > 0),
  kind          category_kind not null,
  -- inventory purchases are not an operating expense; they become COGS when sold
  is_inventory  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (business_id, kind, name)
);
create index categories_business_idx on categories(business_id);

-- ---------- customers & suppliers ----------
create table customers (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  name         text not null check (length(trim(name)) > 0),
  phone        text,
  email        text,
  address      text,
  gstin        text,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index customers_business_idx on customers(business_id);

create table suppliers (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  name         text not null check (length(trim(name)) > 0),
  phone        text,
  email        text,
  address      text,
  gstin        text,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index suppliers_business_idx on suppliers(business_id);

-- ---------- products & inventory ----------
create table products (
  id                    uuid primary key default gen_random_uuid(),
  business_id           uuid not null references businesses(id) on delete cascade,
  name                  text not null check (length(trim(name)) > 0),
  sku                   text,
  unit                  text not null default 'pcs',
  is_service            boolean not null default false,
  purchase_price_paise  bigint not null default 0 check (purchase_price_paise >= 0),
  selling_price_paise   bigint not null default 0 check (selling_price_paise >= 0),
  gst_rate              numeric(5,2) not null default 0 check (gst_rate between 0 and 100),
  stock_qty             numeric(14,3) not null default 0,
  low_stock_threshold   numeric(14,3) not null default 0 check (low_stock_threshold >= 0),
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint products_stock_nonnegative check (stock_qty >= 0)
);
create index products_business_idx on products(business_id);
create unique index products_sku_unique on products(business_id, sku) where sku is not null and sku <> '';

-- ---------- invoices ----------
create table invoice_counters (
  business_id  uuid not null references businesses(id) on delete cascade,
  kind         invoice_kind not null,
  last_value   integer not null default 0,
  primary key (business_id, kind)
);

create table invoices (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references businesses(id) on delete cascade,
  kind            invoice_kind not null,
  number          text not null,
  customer_id     uuid references customers(id) on delete restrict,
  supplier_id     uuid references suppliers(id) on delete restrict,
  issue_date      date not null default current_date,
  due_date        date,
  status          invoice_status not null default 'unpaid',
  subtotal_paise  bigint not null default 0 check (subtotal_paise >= 0),
  gst_paise       bigint not null default 0 check (gst_paise >= 0),
  total_paise     bigint not null default 0 check (total_paise >= 0),
  paid_paise      bigint not null default 0 check (paid_paise >= 0),
  notes           text,
  created_by      uuid references profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint invoices_paid_le_total check (paid_paise <= total_paise),
  constraint invoices_party_matches_kind check (
    (kind = 'sale' and supplier_id is null) or (kind = 'purchase' and customer_id is null)
  ),
  unique (business_id, kind, number)
);
create index invoices_business_date_idx on invoices(business_id, issue_date desc);
create index invoices_customer_idx on invoices(customer_id) where customer_id is not null;
create index invoices_supplier_idx on invoices(supplier_id) where supplier_id is not null;
create index invoices_status_idx on invoices(business_id, kind, status);

create table invoice_items (
  id                 uuid primary key default gen_random_uuid(),
  invoice_id         uuid not null references invoices(id) on delete cascade,
  business_id        uuid not null references businesses(id) on delete cascade,
  product_id         uuid references products(id) on delete restrict,
  description        text not null,
  quantity           numeric(14,3) not null check (quantity > 0),
  unit_price_paise   bigint not null check (unit_price_paise >= 0),
  -- cost snapshot at time of sale; drives cost of goods sold (COGS)
  unit_cost_paise    bigint not null default 0 check (unit_cost_paise >= 0),
  gst_rate           numeric(5,2) not null default 0 check (gst_rate between 0 and 100),
  line_subtotal_paise bigint not null check (line_subtotal_paise >= 0),
  line_gst_paise     bigint not null default 0 check (line_gst_paise >= 0),
  created_at         timestamptz not null default now()
);
create index invoice_items_invoice_idx on invoice_items(invoice_id);
create index invoice_items_business_idx on invoice_items(business_id);

create table inventory_movements (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references businesses(id) on delete cascade,
  product_id       uuid not null references products(id) on delete cascade,
  type             movement_type not null,
  quantity         numeric(14,3) not null check (quantity <> 0), -- signed: + in, - out
  unit_cost_paise  bigint not null default 0 check (unit_cost_paise >= 0),
  invoice_id       uuid references invoices(id) on delete set null,
  note             text,
  created_by       uuid references profiles(id) on delete set null,
  created_at       timestamptz not null default now()
);
create index inventory_movements_product_idx on inventory_movements(product_id, created_at desc);
create index inventory_movements_business_idx on inventory_movements(business_id);

-- ---------- payments & transactions ----------
create table payment_records (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references businesses(id) on delete cascade,
  invoice_id    uuid not null references invoices(id) on delete restrict,
  amount_paise  bigint not null check (amount_paise > 0),
  method        payment_method not null default 'cash',
  paid_on       date not null default current_date,
  note          text,
  created_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index payment_records_invoice_idx on payment_records(invoice_id);
create index payment_records_business_idx on payment_records(business_id, paid_on desc);

create table transactions (
  id                 uuid primary key default gen_random_uuid(),
  business_id        uuid not null references businesses(id) on delete cascade,
  account_id         uuid not null references accounts(id) on delete restrict,
  to_account_id      uuid references accounts(id) on delete restrict, -- transfers only
  category_id        uuid references categories(id) on delete set null,
  type               txn_type not null,
  amount_paise       bigint not null check (amount_paise > 0),
  payment_method     payment_method not null default 'cash',
  occurred_on        date not null default current_date,
  description        text,
  notes              text,
  customer_id        uuid references customers(id) on delete set null,
  supplier_id        uuid references suppliers(id) on delete set null,
  invoice_id         uuid references invoices(id) on delete set null,
  payment_record_id  uuid references payment_records(id) on delete restrict,
  recurring_id       uuid,
  created_by         uuid references profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint transfer_needs_target check (
    (type = 'transfer' and to_account_id is not null and to_account_id <> account_id)
    or (type <> 'transfer' and to_account_id is null)
  )
);
create index transactions_business_date_idx on transactions(business_id, occurred_on desc);
create index transactions_category_idx on transactions(category_id);
create index transactions_account_idx on transactions(account_id);
create index transactions_customer_idx on transactions(customer_id) where customer_id is not null;
create index transactions_supplier_idx on transactions(supplier_id) where supplier_id is not null;

-- ---------- personal finance ----------
create table budgets (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references businesses(id) on delete cascade,
  category_id   uuid not null references categories(id) on delete cascade,
  month         date not null check (extract(day from month) = 1), -- first day of month
  limit_paise   bigint not null check (limit_paise > 0),
  alert_pct     integer not null default 80 check (alert_pct between 1 and 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (business_id, category_id, month)
);
create index budgets_business_month_idx on budgets(business_id, month);

create table savings_goals (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references businesses(id) on delete cascade,
  name          text not null check (length(trim(name)) > 0),
  target_paise  bigint not null check (target_paise > 0),
  saved_paise   bigint not null default 0 check (saved_paise >= 0),
  target_date   date,
  is_completed  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index savings_goals_business_idx on savings_goals(business_id);

create table recurring_transactions (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references businesses(id) on delete cascade,
  account_id       uuid not null references accounts(id) on delete restrict,
  category_id      uuid references categories(id) on delete set null,
  type             txn_type not null check (type in ('income', 'expense')),
  amount_paise     bigint not null check (amount_paise > 0),
  payment_method   payment_method not null default 'upi',
  description      text not null,
  frequency        recurring_freq not null default 'monthly',
  next_run_on      date not null,
  end_on           date,
  is_subscription  boolean not null default false,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index recurring_business_idx on recurring_transactions(business_id, next_run_on);

alter table transactions
  add constraint transactions_recurring_fk
  foreign key (recurring_id) references recurring_transactions(id) on delete set null;

-- ---------- notifications & audit ----------
create table notifications (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  user_id      uuid references profiles(id) on delete cascade, -- null = whole business
  kind         text not null,
  title        text not null,
  body         text,
  is_read      boolean not null default false,
  dedupe_key   text not null,
  created_at   timestamptz not null default now(),
  unique (business_id, dedupe_key)
);
create index notifications_business_idx on notifications(business_id, created_at desc);

create table audit_logs (
  id           bigint generated always as identity primary key,
  business_id  uuid,
  user_id      uuid,
  table_name   text not null,
  record_id    uuid,
  action       text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data     jsonb,
  new_data     jsonb,
  created_at   timestamptz not null default now()
);
create index audit_logs_business_idx on audit_logs(business_id, created_at desc);
create index audit_logs_record_idx on audit_logs(table_name, record_id);


-- ===== 20260101000002_functions_triggers.sql =====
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


-- ===== 20260101000003_rls.sql =====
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


-- ===== 20260101000004_goals.sql =====
-- Savings goal deposits are done atomically in the database (no read-modify-write race).

create or replace function add_to_goal(p_goal uuid, p_amount bigint) returns void
language plpgsql security definer set search_path = public as $$
declare g savings_goals%rowtype;
begin
  select * into g from savings_goals where id = p_goal for update;
  if not found then raise exception 'Goal not found'; end if;
  if not is_member(g.business_id) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_amount is null or p_amount = 0 then raise exception 'Amount must not be zero'; end if;
  if g.saved_paise + p_amount < 0 then raise exception 'You cannot withdraw more than you have saved'; end if;
  update savings_goals
     set saved_paise = saved_paise + p_amount,
         is_completed = (saved_paise + p_amount >= target_paise)
   where id = p_goal;
end $$;

revoke all on function add_to_goal(uuid, bigint) from public, anon;
grant execute on function add_to_goal(uuid, bigint) to authenticated;
