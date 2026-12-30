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
