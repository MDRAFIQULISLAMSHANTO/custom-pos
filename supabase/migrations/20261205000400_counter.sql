-- Phases 5 and 6: customers, selling, payments, dues, incentives, customer returns.

create type public.price_type as enum ('retail', 'wholesale');
create type public.sale_payment_method as enum ('cash', 'bkash', 'nagad', 'rocket', 'card_bank', 'due');
create type public.collect_method as enum ('cash', 'bkash', 'nagad', 'rocket', 'card_bank');

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  name text not null check (length(trim(name)) > 0),
  phone text not null check (phone ~ '^\+?[0-9]{6,15}$'),
  address text,
  due_limit_paisa bigint check (due_limit_paisa is null or due_limit_paisa >= 0), -- R6: null = no limit
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, phone)
);

-- Admin approval for the wholesale switch (R5). Single use, short lived.
create table public.price_approvals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  requested_by uuid not null,
  approved_by uuid not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  sale_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table public.pin_attempts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  user_id uuid not null,
  succeeded boolean not null,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index pin_attempts_idx on public.pin_attempts (user_id, created_at desc);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  bill_no bigint not null,
  business_date date not null,
  staff_id uuid not null,
  customer_id uuid references public.customers (id),
  price_type public.price_type not null,
  approval_id uuid references public.price_approvals (id),
  approved_by uuid,
  total_paisa bigint not null check (total_paisa >= 0),
  items_qty integer not null,
  client_ref uuid unique,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, bill_no)
);
create index sales_shop_date_idx on public.sales (shop_id, business_date);
create index sales_customer_idx on public.sales (customer_id);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  shop_id uuid not null references public.shops (id),
  business_date date not null,
  staff_id uuid not null,
  product_id uuid not null references public.products (id),
  product_name text not null,
  qty integer not null check (qty > 0),
  unit_price_paisa bigint not null check (unit_price_paisa >= 0),
  unit_cost_paisa bigint not null check (unit_cost_paisa >= 0),
  line_total_paisa bigint not null,
  is_incentive boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index sale_items_sale_idx on public.sale_items (sale_id);
create index sale_items_shop_date_idx on public.sale_items (shop_id, business_date);
create index sale_items_product_idx on public.sale_items (product_id, business_date);

create table public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  shop_id uuid not null references public.shops (id),
  staff_id uuid not null,
  business_date date not null,
  method public.sale_payment_method not null,
  amount_paisa bigint not null check (amount_paisa > 0),
  cash_received_paisa bigint,
  change_paisa bigint,
  reference text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index sale_payments_sale_idx on public.sale_payments (sale_id);
create index sale_payments_shop_date_idx on public.sale_payments (shop_id, business_date, staff_id);

-- + owed by the customer to the shop.
create table public.customer_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  shop_id uuid not null references public.shops (id),
  customer_id uuid not null references public.customers (id),
  type text not null check (type in ('sale_due', 'payment', 'return', 'adjustment')),
  amount_paisa bigint not null check (amount_paisa <> 0),
  method public.collect_method,
  ref_table text,
  ref_id uuid,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index customer_ledger_idx on public.customer_ledger_entries (customer_id, created_at);
create trigger customer_ledger_immutable before update or delete on public.customer_ledger_entries
  for each row execute function private.forbid_change();

create table public.customer_payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no bigint not null,
  shop_id uuid not null references public.shops (id),
  customer_id uuid not null references public.customers (id),
  staff_id uuid not null,
  business_date date not null,
  method public.collect_method not null,
  amount_paisa bigint not null check (amount_paisa > 0),
  reference text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index customer_payments_shop_date_idx on public.customer_payments (shop_id, business_date, staff_id);

create table public.customer_returns (
  id uuid primary key default gen_random_uuid(),
  return_no bigint not null,
  shop_id uuid not null references public.shops (id),
  sale_id uuid not null references public.sales (id),
  customer_id uuid references public.customers (id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  refund_method text not null check (refund_method in ('cash', 'due_reduction')),
  refund_total_paisa bigint not null default 0,
  note text,
  requested_by uuid not null,
  decided_by uuid,
  decided_at timestamptz,
  decided_business_date date,
  decision_note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index customer_returns_shop_idx on public.customer_returns (shop_id, status);

create table public.customer_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.customer_returns (id),
  sale_item_id uuid not null references public.sale_items (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  unit_price_paisa bigint not null,
  unit_cost_paisa bigint not null,
  condition text not null check (condition in ('good', 'damaged')),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index customer_return_items_sale_item_idx on public.customer_return_items (sale_item_id);

alter table public.customers enable row level security;
alter table public.price_approvals enable row level security;
alter table public.pin_attempts enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_payments enable row level security;
alter table public.customer_ledger_entries enable row level security;
alter table public.customer_payments enable row level security;
alter table public.customer_returns enable row level security;
alter table public.customer_return_items enable row level security;

-- Staff see their own sales of today; admins see the shop.
create function private.can_read_sale(p_shop_id uuid, p_staff_id uuid, p_business_date date)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_read_shop_private(p_shop_id)
     and (private.is_admin() or (p_staff_id = auth.uid() and p_business_date = private.dhaka_date()))
$$;

create policy customers_select on public.customers for select to authenticated
  using (private.can_read_shop_private(shop_id));
create policy sales_select on public.sales for select to authenticated
  using (private.can_read_sale(shop_id, staff_id, business_date));
create policy sale_items_select on public.sale_items for select to authenticated
  using (private.can_read_shop(shop_id) and private.can_see_product_id(product_id)
         and (private.is_admin() or (staff_id = auth.uid() and business_date = private.dhaka_date())));
create policy sale_payments_select on public.sale_payments for select to authenticated
  using (private.can_read_sale(shop_id, staff_id, business_date));
create policy customer_ledger_select on public.customer_ledger_entries for select to authenticated
  using (private.can_read_shop_private(shop_id));
create policy customer_payments_select on public.customer_payments for select to authenticated
  using (private.can_read_shop_private(shop_id) and (private.is_admin() or staff_id = auth.uid()));
create policy customer_returns_select on public.customer_returns for select to authenticated
  using (private.can_read_shop_private(shop_id) and (private.is_admin() or requested_by = auth.uid()));
create policy customer_return_items_select on public.customer_return_items for select to authenticated
  using (exists (select 1 from public.customer_returns r where r.id = return_id));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.customer_due(p_customer_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_paisa), 0)::bigint from public.customer_ledger_entries where customer_id = p_customer_id
$$;

-- Counter writes: a shop user (any role) at their own shop, never the depot.
create function private.require_counter(p_shop_id uuid)
returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
begin
  v_me := private.assert_can_write(p_shop_id);
  if v_me.shop_id <> p_shop_id or v_me.role = 'depot_admin' then
    perform private.fail('NOT_PERMITTED');
  end if;
  return v_me;
end $$;

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------

create function public.upsert_customer(
  p_id uuid, p_shop_id uuid, p_name text, p_phone text, p_address text default null,
  p_due_limit_paisa bigint default null, p_is_active boolean default true
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_old public.customers;
  v_id uuid;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g');
begin
  if p_id is not null then
    select * into v_old from public.customers where id = p_id for update;
    if v_old.id is null then
      perform private.fail('NOT_FOUND', 'customer');
    end if;
    p_shop_id := v_old.shop_id;
  end if;
  v_me := private.require_counter(p_shop_id);
  -- Only admins set or change the due limit (staff updates leave it as is).
  if v_me.role = 'staff' and v_old.id is null and p_due_limit_paisa is not null then
    perform private.fail('NOT_PERMITTED', 'due limit');
  end if;
  begin
    if v_old.id is null then
      insert into public.customers (shop_id, name, phone, address, due_limit_paisa, created_by)
      values (p_shop_id, trim(p_name), v_phone, nullif(trim(p_address), ''), p_due_limit_paisa, auth.uid())
      returning id into v_id;
    else
      update public.customers set name = trim(p_name), phone = v_phone, address = nullif(trim(p_address), ''),
        due_limit_paisa = case when v_me.role = 'staff' then due_limit_paisa else p_due_limit_paisa end,
        is_active = case when v_me.role = 'staff' then is_active else coalesce(p_is_active, true) end
      where id = v_old.id returning id into v_id;
    end if;
  exception when unique_violation then
    perform private.fail('DUPLICATE_PHONE');
  when check_violation then
    perform private.fail('INVALID_PHONE');
  end;
  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'customer', v_id, p_shop_id,
    case when v_old.id is null then null else to_jsonb(v_old) end,
    (select to_jsonb(c) from public.customers c where c.id = v_id));
  return v_id;
end $$;

create function public.customer_dues(p_shop_id uuid)
returns table (customer_id uuid, due_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select e.customer_id, sum(e.amount_paisa)::bigint
  from public.customer_ledger_entries e where e.shop_id = p_shop_id
  group by e.customer_id
$$;

-- ---------------------------------------------------------------------------
-- Wholesale approval (R5)
-- ---------------------------------------------------------------------------

create function public.approve_wholesale(p_shop_id uuid, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_admin uuid;
  v_id uuid;
begin
  v_me := private.require_counter(p_shop_id);
  if v_me.role = 'shop_admin' then
    v_admin := v_me.user_id;
  else
    if (select count(*) from public.pin_attempts
        where user_id = v_me.user_id and not succeeded and created_at > now() - interval '10 minutes') >= 5 then
      return jsonb_build_object('ok', false, 'error', 'PIN_LOCKED');
    end if;
    select p.user_id into v_admin from public.profiles p
    where p.is_active and p.approval_pin_hash is not null
      and ((p.role = 'shop_admin' and p.shop_id = p_shop_id) or p.role = 'depot_admin')
      and p.approval_pin_hash = extensions.crypt(coalesce(p_pin, ''), p.approval_pin_hash)
    order by (p.role = 'shop_admin') desc
    limit 1;
    insert into public.pin_attempts (shop_id, user_id, succeeded, created_by)
    values (p_shop_id, v_me.user_id, v_admin is not null, v_me.user_id);
    if v_admin is null then
      return jsonb_build_object('ok', false, 'error', 'INVALID_PIN');
    end if;
  end if;
  insert into public.price_approvals (shop_id, requested_by, approved_by, expires_at, created_by)
  values (p_shop_id, v_me.user_id, v_admin, now() + interval '15 minutes', v_me.user_id)
  returning id into v_id;
  perform private.audit('approve_wholesale', 'price_approval', v_id, p_shop_id, null,
    jsonb_build_object('requested_by', v_me.user_id, 'approved_by', v_admin));
  return jsonb_build_object('ok', true, 'approval_id', v_id,
    'approved_by_name', (select display_name from public.profiles where user_id = v_admin));
end $$;

-- ---------------------------------------------------------------------------
-- Selling
-- ---------------------------------------------------------------------------

-- p_items:    [{product_id, qty, is_incentive?}]   (prices always come from the product)
-- p_payments: [{method, amount_paisa, cash_received_paisa?, reference?}]
create function public.create_sale(
  p_shop_id uuid, p_customer_id uuid, p_price_type public.price_type, p_approval_id uuid,
  p_items jsonb, p_payments jsonb, p_client_ref uuid default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_existing public.sales;
  v_customer public.customers;
  v_approval public.price_approvals;
  v_id uuid := gen_random_uuid();
  v_bill bigint;
  v_date date := private.dhaka_date();
  v_line record;
  v_product public.products;
  v_unit bigint;
  v_cost bigint;
  v_total bigint := 0;
  v_qty int := 0;
  v_pay record;
  v_paid bigint := 0;
  v_due bigint := 0;
  v_change bigint := 0;
  v_current_due bigint;
begin
  v_me := private.require_counter(p_shop_id);

  if p_client_ref is not null then
    select * into v_existing from public.sales where client_ref = p_client_ref;
    if v_existing.id is not null then
      return jsonb_build_object('id', v_existing.id, 'bill_no', v_existing.bill_no,
        'total_paisa', v_existing.total_paisa, 'duplicate', true);
    end if;
  end if;

  if p_customer_id is not null then
    select * into v_customer from public.customers where id = p_customer_id and shop_id = p_shop_id and is_active;
    if v_customer.id is null then
      perform private.fail('NOT_FOUND', 'customer');
    end if;
  end if;

  if p_price_type = 'wholesale' then
    select * into v_approval from public.price_approvals
    where id = p_approval_id and shop_id = p_shop_id and used_at is null and expires_at > now()
    for update;
    if v_approval.id is null then
      perform private.fail('APPROVAL_REQUIRED');
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e
             where coalesce((e ->> 'qty')::numeric, 0) <= 0 or (e ->> 'qty')::numeric <> trunc((e ->> 'qty')::numeric)) then
    perform private.fail('INVALID_QTY');
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e where coalesce((e ->> 'is_incentive')::boolean, false))
     and private.rule_text('incentive_mode', p_shop_id) <> 'free_item' then
    perform private.fail('NOT_PERMITTED', 'incentives');
  end if;

  perform private.lock_stock(p_shop_id, array(select distinct (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e));

  -- Check the whole cart first so the error names the first short product.
  for v_line in
    select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::int)::int as qty
    from jsonb_array_elements(p_items) e group by 1 order by 1
  loop
    v_product := private.product_for_shop(v_line.product_id, p_shop_id);
    if not v_product.is_active then
      perform private.fail('NOT_FOUND', 'product ' || v_line.product_id);
    end if;
    if private.qty(p_shop_id, v_line.product_id) < v_line.qty then
      perform private.fail('INSUFFICIENT_STOCK',
        'available=' || private.qty(p_shop_id, v_line.product_id) || ' product=' || v_line.product_id);
    end if;
  end loop;

  v_bill := private.next_no(p_shop_id, 'bill');

  insert into public.sales (id, shop_id, bill_no, business_date, staff_id, customer_id, price_type, approval_id,
    approved_by, total_paisa, items_qty, client_ref, note, created_by)
  values (v_id, p_shop_id, v_bill, v_date, v_me.user_id, p_customer_id, p_price_type, v_approval.id,
    v_approval.approved_by, 0, 0, p_client_ref, p_note, v_me.user_id);

  for v_line in
    select (e ->> 'product_id')::uuid as product_id, coalesce((e ->> 'is_incentive')::boolean, false) as is_incentive,
           sum((e ->> 'qty')::int)::int as qty
    from jsonb_array_elements(p_items) e group by 1, 2 order by 1, 2
  loop
    select * into v_product from public.products where id = v_line.product_id;
    v_unit := case when v_line.is_incentive then 0
                   when p_price_type = 'wholesale' then v_product.wholesale_price_paisa
                   else v_product.retail_price_paisa end;
    v_cost := private.take(p_shop_id, v_line.product_id, v_line.qty,
      case when v_line.is_incentive then 'incentive' else 'sale' end::public.movement_type, 'sales', v_id);
    insert into public.sale_items (sale_id, shop_id, business_date, staff_id, product_id, product_name, qty,
      unit_price_paisa, unit_cost_paisa, line_total_paisa, is_incentive, created_by)
    values (v_id, p_shop_id, v_date, v_me.user_id, v_line.product_id, v_product.name, v_line.qty,
      v_unit, v_cost, v_unit * v_line.qty, v_line.is_incentive, v_me.user_id);
    v_total := v_total + v_unit * v_line.qty;
    v_qty := v_qty + v_line.qty;
  end loop;

  -- Payments must cover the bill exactly; only cash may be over-tendered (change).
  if p_payments is null or jsonb_typeof(p_payments) <> 'array' then
    p_payments := '[]';
  end if;
  if (select count(*) from jsonb_array_elements(p_payments) e) <>
     (select count(distinct e ->> 'method') from jsonb_array_elements(p_payments) e) then
    perform private.fail('DUPLICATE_METHOD');
  end if;
  for v_pay in
    select e ->> 'method' as method, (e ->> 'amount_paisa')::numeric as amount,
           (e ->> 'cash_received_paisa')::numeric as received, nullif(trim(e ->> 'reference'), '') as reference
    from jsonb_array_elements(p_payments) e
  loop
    if v_pay.method is null or v_pay.method not in ('cash', 'bkash', 'nagad', 'rocket', 'card_bank', 'due') then
      perform private.fail('INVALID_METHOD');
    end if;
    if v_pay.amount is null or v_pay.amount <= 0 or v_pay.amount <> trunc(v_pay.amount) then
      perform private.fail('INVALID_AMOUNT');
    end if;
    if v_pay.method = 'cash' then
      if v_pay.received is not null and (v_pay.received < v_pay.amount or v_pay.received <> trunc(v_pay.received)) then
        perform private.fail('CASH_SHORT');
      end if;
      v_change := coalesce(v_pay.received, v_pay.amount)::bigint - v_pay.amount::bigint;
    elsif v_pay.method = 'due' then
      v_due := v_pay.amount::bigint;
    end if;
    insert into public.sale_payments (sale_id, shop_id, staff_id, business_date, method, amount_paisa,
      cash_received_paisa, change_paisa, reference, created_by)
    values (v_id, p_shop_id, v_me.user_id, v_date, v_pay.method::public.sale_payment_method, v_pay.amount::bigint,
      case when v_pay.method = 'cash' then coalesce(v_pay.received, v_pay.amount)::bigint end,
      case when v_pay.method = 'cash' then v_change end, v_pay.reference, v_me.user_id);
    v_paid := v_paid + v_pay.amount::bigint;
  end loop;

  if v_paid <> v_total then
    perform private.fail('PAYMENT_MISMATCH', 'expected=' || v_total || ' got=' || v_paid);
  end if;

  if v_due > 0 then
    if v_customer.id is null then
      perform private.fail('FLYING_CUSTOMER_NO_DUE');
    end if;
    v_current_due := private.customer_due(v_customer.id);
    if v_customer.due_limit_paisa is not null and v_current_due + v_due > v_customer.due_limit_paisa then
      perform private.fail('DUE_LIMIT_EXCEEDED', 'available=' || greatest(v_customer.due_limit_paisa - v_current_due, 0));
    end if;
    insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, ref_id, note, created_by)
    values (p_shop_id, v_customer.id, 'sale_due', v_due, 'sales', v_id, 'Bill #' || v_bill, v_me.user_id);
  end if;

  update public.sales set total_paisa = v_total, items_qty = v_qty where id = v_id;
  if v_approval.id is not null then
    update public.price_approvals set used_at = now(), sale_id = v_id where id = v_approval.id;
  end if;

  perform private.audit('create', 'sale', v_id, p_shop_id, null, jsonb_build_object(
    'bill_no', v_bill, 'total_paisa', v_total, 'price_type', p_price_type, 'approved_by', v_approval.approved_by,
    'customer_id', p_customer_id, 'items', p_items, 'payments', p_payments));

  return jsonb_build_object('id', v_id, 'bill_no', v_bill, 'total_paisa', v_total, 'change_paisa', v_change,
    'duplicate', false);
end $$;

-- ---------------------------------------------------------------------------
-- Customer payments and returns
-- ---------------------------------------------------------------------------

create function public.record_customer_payment(
  p_customer_id uuid, p_method public.collect_method, p_amount_paisa bigint, p_reference text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_c public.customers;
  v_due bigint;
  v_id uuid;
  v_no bigint;
begin
  select * into v_c from public.customers where id = p_customer_id;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'customer');
  end if;
  v_me := private.require_counter(v_c.shop_id);
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  perform 1 from public.customers where id = v_c.id for update;
  v_due := private.customer_due(v_c.id);
  if p_amount_paisa > v_due then
    perform private.fail('OVERPAYMENT', 'due=' || v_due);
  end if;
  v_no := private.next_no(v_c.shop_id, 'customer_receipt');
  insert into public.customer_payments (receipt_no, shop_id, customer_id, staff_id, business_date, method, amount_paisa, reference, created_by)
  values (v_no, v_c.shop_id, v_c.id, v_me.user_id, private.dhaka_date(), p_method, p_amount_paisa, nullif(trim(p_reference), ''), v_me.user_id)
  returning id into v_id;
  insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, method, ref_table, ref_id, note, created_by)
  values (v_c.shop_id, v_c.id, 'payment', -p_amount_paisa, p_method, 'customer_payments', v_id, 'Receipt #' || v_no, v_me.user_id);
  perform private.audit('create', 'customer_payment', v_id, v_c.shop_id, jsonb_build_object('due_paisa', v_due),
    jsonb_build_object('due_paisa', v_due - p_amount_paisa, 'method', p_method, 'amount_paisa', p_amount_paisa));
  return jsonb_build_object('id', v_id, 'receipt_no', v_no, 'due_paisa', v_due - p_amount_paisa);
end $$;

-- p_items: [{sale_item_id, qty, condition}]
create function public.request_customer_return(
  p_sale_id uuid, p_items jsonb, p_refund_method text, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_sale public.sales;
  v_id uuid;
  v_no bigint;
  v_line record;
  v_si public.sale_items;
  v_already int;
  v_total bigint := 0;
begin
  select * into v_sale from public.sales where id = p_sale_id;
  if v_sale.id is null then
    perform private.fail('NOT_FOUND', 'sale');
  end if;
  v_me := private.require_counter(v_sale.shop_id);
  if private.rule_text('customer_returns_enabled', v_sale.shop_id) <> 'true' then
    perform private.fail('NOT_PERMITTED', 'customer returns are off');
  end if;
  if p_refund_method not in ('cash', 'due_reduction') then
    perform private.fail('INVALID_METHOD');
  end if;
  if p_refund_method = 'due_reduction' and v_sale.customer_id is null then
    perform private.fail('FLYING_CUSTOMER_NO_DUE');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;
  perform 1 from public.sales where id = v_sale.id for update;

  v_no := private.next_no(v_sale.shop_id, 'customer_return');
  insert into public.customer_returns (id, return_no, shop_id, sale_id, customer_id, refund_method, note, requested_by, created_by)
  values (gen_random_uuid(), v_no, v_sale.shop_id, v_sale.id, v_sale.customer_id, p_refund_method, p_note, v_me.user_id, v_me.user_id)
  returning id into v_id;

  for v_line in
    select (e ->> 'sale_item_id')::uuid as sale_item_id, (e ->> 'qty')::int as qty, coalesce(e ->> 'condition', 'good') as condition
    from jsonb_array_elements(p_items) e
  loop
    select * into v_si from public.sale_items where id = v_line.sale_item_id and sale_id = v_sale.id;
    if v_si.id is null then
      perform private.fail('NOT_FOUND', 'sale item');
    end if;
    if v_line.condition not in ('good', 'damaged') then
      perform private.fail('INVALID_CONDITION');
    end if;
    select coalesce(sum(ri.qty), 0) into v_already
    from public.customer_return_items ri join public.customer_returns r on r.id = ri.return_id
    where ri.sale_item_id = v_si.id and r.status in ('pending', 'approved');
    if v_line.qty is null or v_line.qty <= 0 or v_line.qty > v_si.qty - v_already then
      perform private.fail('INVALID_QTY', 'returnable=' || (v_si.qty - v_already));
    end if;
    insert into public.customer_return_items (return_id, sale_item_id, product_id, qty, unit_price_paisa, unit_cost_paisa, condition, created_by)
    values (v_id, v_si.id, v_si.product_id, v_line.qty, v_si.unit_price_paisa, v_si.unit_cost_paisa, v_line.condition, v_me.user_id);
    v_total := v_total + v_line.qty::bigint * v_si.unit_price_paisa;
  end loop;

  update public.customer_returns set refund_total_paisa = v_total where id = v_id;
  perform private.audit('request', 'customer_return', v_id, v_sale.shop_id, null,
    jsonb_build_object('return_no', v_no, 'refund_total_paisa', v_total, 'items', p_items));
  return jsonb_build_object('id', v_id, 'return_no', v_no, 'refund_total_paisa', v_total);
end $$;

create function public.decide_customer_return(p_return_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_r public.customer_returns;
  v_item public.customer_return_items;
  v_due bigint;
begin
  select * into v_r from public.customer_returns where id = p_return_id for update;
  if v_r.id is null then
    perform private.fail('NOT_FOUND', 'return');
  end if;
  perform private.require_shop_admin(v_r.shop_id);
  if v_r.status <> 'pending' then
    perform private.fail('ALREADY_DECIDED');
  end if;

  if p_approve then
    if v_r.refund_method = 'due_reduction' then
      v_due := private.customer_due(v_r.customer_id);
      if v_r.refund_total_paisa > v_due then
        perform private.fail('REFUND_EXCEEDS_DUE', 'due=' || v_due);
      end if;
    end if;
    for v_item in select * from public.customer_return_items where return_id = v_r.id order by id loop
      -- Back into the shop's returned bucket, then inspected straight away.
      perform private.move(v_r.shop_id, v_item.product_id, 'returned', v_item.qty, v_item.unit_cost_paisa,
        'customer_return', 'customer_returns', v_r.id);
      perform private.move(v_r.shop_id, v_item.product_id, 'returned', -v_item.qty, v_item.unit_cost_paisa,
        'return_inspect', 'customer_returns', v_r.id);
      perform private.move(v_r.shop_id, v_item.product_id,
        case when v_item.condition = 'good' then 'saleable' else 'damaged' end::public.stock_bucket,
        v_item.qty, v_item.unit_cost_paisa, 'return_inspect', 'customer_returns', v_r.id);
    end loop;
    if v_r.refund_method = 'due_reduction' and v_r.refund_total_paisa > 0 then
      insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, ref_id, note, created_by)
      values (v_r.shop_id, v_r.customer_id, 'return', -v_r.refund_total_paisa, 'customer_returns', v_r.id,
              'Return #' || v_r.return_no, auth.uid());
    end if;
  end if;

  update public.customer_returns set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decided_business_date = private.dhaka_date(), decision_note = p_note
  where id = v_r.id;
  perform private.audit(case when p_approve then 'approve' else 'reject' end, 'customer_return', v_r.id, v_r.shop_id,
    jsonb_build_object('status', 'pending'), jsonb_build_object('refund_total_paisa', v_r.refund_total_paisa, 'note', p_note));
end $$;
