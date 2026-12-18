-- Client notes, pages 6–7 (docs/superpowers/plans/2026-12-18-client-feedback.md)
--   1. Companies: every product may belong to a company; stock is shown company by company.
--   2. A customer's account: a positive balance is due, a negative one is store credit.
--      Old due (or an advance) can be paid at the counter in the same transaction as a bill.
--   3. Store credit is spent with the payment method 'credit', never beyond what is there.
--   4. Gift vouchers: a fixed amount, used once, paid with the method 'voucher'.
--   Vouchers and credit are not money: the day book leaves them out, and P&L shows the
--   vouchers as a cost.

-- ---------------------------------------------------------------------------
-- 1. Companies
-- ---------------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);
create unique index companies_name_key on public.companies (lower(trim(name)));
alter table public.companies enable row level security;
-- Company names are not private: every signed-in user reads them (product forms, stock).
create policy companies_select on public.companies for select to authenticated using (true);
grant select on public.companies to authenticated, service_role;

-- The client's companies as they listed them. Master data, not demo data: it survives
-- demo reset and go-live. The second name is read from handwriting; rename in Settings.
insert into public.companies (name, created_at) values
  ('Unani Company', now()),
  ('Genuine Chemical Company', now() + interval '1 second'),
  ('Genuine Herbal Company', now() + interval '2 seconds')
on conflict do nothing;

alter table public.products add column if not exists company_id uuid references public.companies (id);
create index if not exists products_company_idx on public.products (company_id);

create function public.save_company(p_id uuid, p_name text, p_is_active boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old public.companies;
  v_id uuid;
  v_name text := trim(coalesce(p_name, ''));
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  if v_name = '' then
    perform private.fail('INVALID_NAME');
  end if;
  if p_id is not null then
    select * into v_old from public.companies where id = p_id for update;
    if v_old.id is null then
      perform private.fail('NOT_FOUND', 'company');
    end if;
  end if;
  begin
    if v_old.id is null then
      insert into public.companies (name, is_active, created_by) values (v_name, coalesce(p_is_active, true), auth.uid())
      returning id into v_id;
    else
      update public.companies set name = v_name, is_active = coalesce(p_is_active, true), updated_at = now()
      where id = v_old.id returning id into v_id;
    end if;
  exception when unique_violation then
    perform private.fail('DUPLICATE_NAME');
  end;
  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'company', v_id, private.depot_id(),
    case when v_old.id is null then null else to_jsonb(v_old) end,
    (select to_jsonb(c) from public.companies c where c.id = v_id));
  return v_id;
end $$;

-- upsert_product gains p_company_id (a new last parameter, so named calls keep working).
drop function public.upsert_product(uuid, uuid, text, text, text, bigint, bigint, bigint, integer, boolean);
create function public.upsert_product(
  p_id uuid, p_owner_shop_id uuid, p_name text, p_barcode text, p_unit text,
  p_purchase_price_paisa bigint, p_wholesale_price_paisa bigint, p_retail_price_paisa bigint,
  p_reorder_level integer default null, p_is_active boolean default true, p_company_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_owner public.shops;
  v_old public.products;
  v_id uuid;
  v_barcode text := nullif(trim(p_barcode), '');
begin
  if p_id is not null then
    select * into v_old from public.products where id = p_id for update;
    if v_old.id is null then
      perform private.fail('NOT_FOUND', 'product');
    end if;
    p_owner_shop_id := v_old.owner_shop_id;
  end if;
  select * into v_owner from public.shops where id = p_owner_shop_id;
  if v_owner.id is null then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  v_me := private.assert_can_write(v_owner.id);

  if v_owner.type = 'depot' then
    if v_me.role <> 'depot_admin' then
      perform private.fail('NOT_PERMITTED');
    end if;
  elsif v_owner.type = 'own_business' then
    if v_me.role = 'staff' or (v_me.role = 'depot_admin' and not private.depot_full_view(v_owner.id)) then
      perform private.fail('NOT_PERMITTED');
    end if;
    -- D5: may the shop set prices of its own products?
    if v_me.role = 'shop_admin' and v_old.id is not null
       and private.rule_text('own_business_prices_own_products', v_owner.id) = 'false'
       and (p_purchase_price_paisa, p_wholesale_price_paisa, p_retail_price_paisa)
           is distinct from (v_old.purchase_price_paisa, v_old.wholesale_price_paisa, v_old.retail_price_paisa) then
      perform private.fail('PRICE_LOCKED');
    end if;
  else
    perform private.fail('NOT_PERMITTED', 'partnership shops cannot add products');
  end if;

  if p_company_id is not null and not exists (select 1 from public.companies where id = p_company_id) then
    perform private.fail('NOT_FOUND', 'company');
  end if;

  -- A shop's own barcode may not shadow a depot product at the counter.
  if v_barcode is not null and v_owner.type <> 'depot' and exists (
       select 1 from public.products where owner_shop_id = private.depot_id() and barcode = v_barcode) then
    perform private.fail('DUPLICATE_BARCODE');
  end if;

  begin
    if v_old.id is null then
      insert into public.products (owner_shop_id, name, barcode, unit, purchase_price_paisa,
        wholesale_price_paisa, retail_price_paisa, reorder_level, is_active, company_id, created_by)
      values (v_owner.id, trim(p_name), v_barcode, coalesce(nullif(trim(p_unit), ''), 'pcs'),
        p_purchase_price_paisa, p_wholesale_price_paisa, p_retail_price_paisa, p_reorder_level,
        coalesce(p_is_active, true), p_company_id, auth.uid())
      returning id into v_id;
    else
      update public.products set name = trim(p_name), barcode = v_barcode,
        unit = coalesce(nullif(trim(p_unit), ''), 'pcs'),
        purchase_price_paisa = p_purchase_price_paisa, wholesale_price_paisa = p_wholesale_price_paisa,
        retail_price_paisa = p_retail_price_paisa, reorder_level = p_reorder_level,
        is_active = coalesce(p_is_active, true), company_id = p_company_id, updated_at = now()
      where id = v_old.id returning id into v_id;
    end if;
  exception when unique_violation then
    perform private.fail('DUPLICATE_BARCODE');
  end;

  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'product', v_id,
    v_owner.id, case when v_old.id is null then null else to_jsonb(v_old) end,
    (select to_jsonb(p) from public.products p where p.id = v_id));
  return v_id;
end $$;

-- Saleable stock of one shop, company by company. RLS decides what the caller sees.
create function public.stock_by_company(p_shop_id uuid)
returns table (company_id uuid, company_name text, products bigint, saleable_qty bigint, value_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name, count(*)::bigint, coalesce(sum(b.saleable_qty), 0)::bigint,
         coalesce(sum(b.saleable_value_paisa), 0)::bigint
    from public.stock_balances b
    join public.products p on p.id = b.product_id
    left join public.companies c on c.id = p.company_id
   where b.shop_id = p_shop_id
   group by c.id, c.name
   order by (c.id is null), coalesce(sum(b.saleable_value_paisa), 0) desc, c.name;
$$;

-- ---------------------------------------------------------------------------
-- 2–3. Customer account: pay old due at the counter, store credit
-- ---------------------------------------------------------------------------

alter table public.customer_payments add column if not exists sale_id uuid references public.sales (id);
create index if not exists customer_payments_sale_idx on public.customer_payments (sale_id);

-- p_allow_credit: money above the due is kept as store credit (a negative balance).
drop function public.record_customer_payment(uuid, public.collect_method, bigint, text);
create function public.record_customer_payment(
  p_customer_id uuid, p_method public.collect_method, p_amount_paisa bigint, p_reference text default null,
  p_allow_credit boolean default false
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
  if p_amount_paisa > v_due and not coalesce(p_allow_credit, false) then
    perform private.fail('OVERPAYMENT', 'due=' || greatest(v_due, 0));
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

-- A return refunded to the account may now go past the due: the rest is store credit.
create or replace function public.decide_customer_return(p_return_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_r public.customer_returns;
  v_item public.customer_return_items;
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

-- ---------------------------------------------------------------------------
-- 4. Gift vouchers
-- ---------------------------------------------------------------------------

create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  -- 8 characters, without 0/O and 1/I so a code read aloud is not mistyped.
  code text not null check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  amount_paisa bigint not null check (amount_paisa > 0),
  expires_on date,
  status text not null default 'issued' check (status in ('issued', 'redeemed', 'void')),
  note text,
  redeemed_sale_id uuid references public.sales (id),
  redeemed_at timestamptz,
  redeemed_by uuid,
  voided_at timestamptz,
  voided_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, code)
);
create index vouchers_shop_idx on public.vouchers (shop_id, created_at desc);
alter table public.vouchers enable row level security;
-- Admins read their shop's vouchers; the counter checks a code through check_voucher.
create policy vouchers_select on public.vouchers for select to authenticated
  using (private.is_admin() and private.can_read_shop_private(shop_id));
grant select on public.vouchers to authenticated, service_role;

create function public.issue_voucher(p_shop_id uuid, p_amount_paisa bigint, p_expires_on date default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  v_id uuid;
  v_try int := 0;
begin
  v_me := private.require_shop_admin(p_shop_id);
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if p_expires_on is not null and p_expires_on < private.dhaka_date() then
    perform private.fail('INVALID_DATE');
  end if;
  loop
    v_try := v_try + 1;
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      -- 256 is a multiple of 32, so every character is equally likely.
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    begin
      insert into public.vouchers (shop_id, code, amount_paisa, expires_on, note, created_by)
      values (p_shop_id, v_code, p_amount_paisa, p_expires_on, nullif(trim(p_note), ''), v_me.user_id)
      returning id into v_id;
      exit;
    exception when unique_violation then
      if v_try >= 5 then raise; end if;
    end;
  end loop;
  perform private.audit('issue', 'voucher', v_id, p_shop_id, null,
    jsonb_build_object('code', v_code, 'amount_paisa', p_amount_paisa, 'expires_on', p_expires_on));
  return jsonb_build_object('id', v_id, 'code', v_code, 'amount_paisa', p_amount_paisa, 'expires_on', p_expires_on);
end $$;

create function public.void_voucher(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.vouchers;
begin
  select * into v from public.vouchers where id = p_id for update;
  if v.id is null then
    perform private.fail('NOT_FOUND', 'voucher');
  end if;
  perform private.require_shop_admin(v.shop_id);
  if v.status = 'redeemed' then
    perform private.fail('VOUCHER_USED');
  elsif v.status = 'void' then
    perform private.fail('ALREADY_VOIDED');
  end if;
  update public.vouchers set status = 'void', voided_at = now(), voided_by = auth.uid() where id = v.id;
  perform private.audit('void', 'voucher', v.id, v.shop_id, jsonb_build_object('status', v.status), jsonb_build_object('status', 'void'));
end $$;

-- The one rule for a code, shared by check_voucher and create_sale.
create function private.voucher_for(p_shop_id uuid, p_code text, p_lock boolean)
returns public.vouchers language plpgsql security definer set search_path = '' as $$
declare
  v public.vouchers;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  if p_lock then
    select * into v from public.vouchers where shop_id = p_shop_id and code = v_code for update;
  else
    select * into v from public.vouchers where shop_id = p_shop_id and code = v_code;
  end if;
  if v.id is null then
    perform private.fail('VOUCHER_NOT_FOUND');
  elsif v.status = 'redeemed' then
    perform private.fail('VOUCHER_USED');
  elsif v.status = 'void' then
    perform private.fail('VOUCHER_VOID');
  elsif v.expires_on is not null and v.expires_on < private.dhaka_date() then
    perform private.fail('VOUCHER_EXPIRED');
  end if;
  return v;
end $$;

create function public.check_voucher(p_shop_id uuid, p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v public.vouchers;
begin
  perform private.require_counter(p_shop_id);
  v := private.voucher_for(p_shop_id, p_code, false);
  return jsonb_build_object('id', v.id, 'code', v.code, 'amount_paisa', v.amount_paisa, 'expires_on', v.expires_on, 'status', v.status);
end $$;

-- ---------------------------------------------------------------------------
-- Selling: create_sale learns 'credit' and 'voucher'; checkout adds the account payment
-- ---------------------------------------------------------------------------

-- p_items:    [{product_id, qty, is_incentive?}]   (prices always come from the product)
-- p_payments: [{method, amount_paisa, cash_received_paisa?, reference?}]
--             credit: from the customer's store credit; voucher: reference = the code
create or replace function public.create_sale(
  p_shop_id uuid, p_customer_id uuid, p_price_type public.price_type, p_approval_id uuid,
  p_items jsonb, p_payments jsonb, p_client_ref uuid default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_existing public.sales;
  v_customer public.customers;
  v_approval public.price_approvals;
  v_voucher public.vouchers;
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
  v_credit bigint := 0;
  v_change bigint := 0;
  v_current_due bigint;
  v_reference text;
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
    if v_pay.method is null
       or v_pay.method not in ('cash', 'bkash', 'nagad', 'rocket', 'card_bank', 'due', 'credit', 'voucher') then
      perform private.fail('INVALID_METHOD');
    end if;
    if v_pay.amount is null or v_pay.amount <= 0 or v_pay.amount <> trunc(v_pay.amount) then
      perform private.fail('INVALID_AMOUNT');
    end if;
    v_reference := v_pay.reference;
    if v_pay.method = 'cash' then
      if v_pay.received is not null and (v_pay.received < v_pay.amount or v_pay.received <> trunc(v_pay.received)) then
        perform private.fail('CASH_SHORT');
      end if;
      v_change := coalesce(v_pay.received, v_pay.amount)::bigint - v_pay.amount::bigint;
    elsif v_pay.method = 'due' then
      v_due := v_pay.amount::bigint;
    elsif v_pay.method = 'credit' then
      v_credit := v_pay.amount::bigint;
    elsif v_pay.method = 'voucher' then
      -- One use: the whole voucher is spent, even on a smaller bill.
      v_voucher := private.voucher_for(p_shop_id, v_pay.reference, true);
      if v_pay.amount > v_voucher.amount_paisa then
        perform private.fail('VOUCHER_AMOUNT', 'value=' || v_voucher.amount_paisa);
      end if;
      update public.vouchers set status = 'redeemed', redeemed_sale_id = v_id, redeemed_at = now(), redeemed_by = v_me.user_id
      where id = v_voucher.id;
      v_reference := v_voucher.code;
    end if;
    insert into public.sale_payments (sale_id, shop_id, staff_id, business_date, method, amount_paisa,
      cash_received_paisa, change_paisa, reference, created_by)
    values (v_id, p_shop_id, v_me.user_id, v_date, v_pay.method::public.sale_payment_method, v_pay.amount::bigint,
      case when v_pay.method = 'cash' then coalesce(v_pay.received, v_pay.amount)::bigint end,
      case when v_pay.method = 'cash' then v_change end, v_reference, v_me.user_id);
    v_paid := v_paid + v_pay.amount::bigint;
  end loop;

  if v_paid <> v_total then
    perform private.fail('PAYMENT_MISMATCH', 'expected=' || v_total || ' got=' || v_paid);
  end if;

  if v_due > 0 or v_credit > 0 then
    if v_customer.id is null then
      if v_due > 0 then
        perform private.fail('FLYING_CUSTOMER_NO_DUE');
      end if;
      perform private.fail('CUSTOMER_REQUIRED');
    end if;
    perform 1 from public.customers where id = v_customer.id for update;
    v_current_due := private.customer_due(v_customer.id);
    if v_credit > greatest(-v_current_due, 0) then
      perform private.fail('INSUFFICIENT_CREDIT', 'available=' || greatest(-v_current_due, 0));
    end if;
    if v_due > 0 and v_customer.due_limit_paisa is not null
       and v_current_due + v_credit + v_due > v_customer.due_limit_paisa then
      perform private.fail('DUE_LIMIT_EXCEEDED',
        'available=' || greatest(v_customer.due_limit_paisa - (v_current_due + v_credit), 0));
    end if;
    if v_credit > 0 then
      insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, ref_id, note, created_by)
      values (p_shop_id, v_customer.id, 'sale_due', v_credit, 'sales', v_id, 'Bill #' || v_bill || ' · credit', v_me.user_id);
    end if;
    if v_due > 0 then
      insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, ref_id, note, created_by)
      values (p_shop_id, v_customer.id, 'sale_due', v_due, 'sales', v_id, 'Bill #' || v_bill, v_me.user_id);
    end if;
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

-- A bill and, optionally, money toward the customer's account, in one transaction.
-- p_account_payment: {method, amount_paisa, reference?}. It clears old due first;
-- anything above the due is kept as store credit.
create function public.checkout(
  p_shop_id uuid, p_customer_id uuid, p_price_type public.price_type, p_approval_id uuid,
  p_items jsonb, p_payments jsonb, p_account_payment jsonb default null,
  p_client_ref uuid default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_amount numeric := coalesce((p_account_payment ->> 'amount_paisa')::numeric, 0);
  v_method text := p_account_payment ->> 'method';
  v_before bigint;
  v_sale jsonb;
  v_pay jsonb;
begin
  if v_amount < 0 or v_amount <> trunc(v_amount) then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if v_amount > 0 then
    if v_method is null or v_method not in ('cash', 'bkash', 'nagad', 'rocket', 'card_bank') then
      perform private.fail('INVALID_METHOD');
    end if;
    if p_customer_id is null then
      perform private.fail('CUSTOMER_REQUIRED');
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(p_payments, '[]')) e
               where e ->> 'method' = 'due' and coalesce((e ->> 'amount_paisa')::numeric, 0) > 0) then
      perform private.fail('ACCOUNT_PAYMENT_WITH_DUE');
    end if;
  end if;
  if p_customer_id is not null then
    perform 1 from public.customers where id = p_customer_id for update;
    v_before := private.customer_due(p_customer_id);
  end if;

  v_sale := public.create_sale(p_shop_id, p_customer_id, p_price_type, p_approval_id, p_items, p_payments, p_client_ref, p_note);
  if (v_sale ->> 'duplicate')::boolean then
    return v_sale || jsonb_build_object('balance_before_paisa', null, 'account_paid_paisa', 0,
      'balance_after_paisa', case when p_customer_id is null then null else private.customer_due(p_customer_id) end);
  end if;

  if v_amount > 0 then
    v_pay := public.record_customer_payment(p_customer_id, v_method::public.collect_method, v_amount::bigint,
      p_account_payment ->> 'reference', true);
    update public.customer_payments set sale_id = (v_sale ->> 'id')::uuid where id = (v_pay ->> 'id')::uuid;
  end if;

  return v_sale || jsonb_build_object(
    'balance_before_paisa', v_before,
    'account_paid_paisa', v_amount::bigint,
    'balance_after_paisa', case when p_customer_id is null then null else private.customer_due(p_customer_id) end);
end $$;

-- ---------------------------------------------------------------------------
-- Accounting and P&L
-- ---------------------------------------------------------------------------

-- Credit and vouchers are not money received: the day book leaves them out, as it does due.
create or replace function public.money_book(p_shop_id uuid, p_from date, p_to date)
returns table (
  happened_at timestamptz, business_date date, journal text, direction text,
  amount_paisa bigint, kind text, ref text, party text
)
language sql stable security invoker set search_path = ''
as $$
  select * from (
    select sp.created_at, sp.business_date,
           case sp.method::text when 'card_bank' then 'bank' else sp.method::text end,
           'in', sp.amount_paisa, 'sale', s.bill_no::text, c.name
      from public.sale_payments sp
      join public.sales s on s.id = sp.sale_id
      left join public.customers c on c.id = s.customer_id
     where sp.shop_id = p_shop_id and sp.method::text not in ('due', 'credit', 'voucher')
       and sp.business_date between p_from and p_to
    union all
    select cp.created_at, cp.business_date,
           case cp.method::text when 'card_bank' then 'bank' else cp.method::text end,
           'in', cp.amount_paisa, 'due_collected', cp.receipt_no::text, c.name
      from public.customer_payments cp
      left join public.customers c on c.id = cp.customer_id
     where cp.shop_id = p_shop_id
       and cp.business_date between p_from and p_to
    union all
    select pay.received_at, private.dhaka_date(pay.received_at), pay.method::text,
           'out', pay.amount_paisa, 'paid_to_depot', pay.payment_no::text,
           (select d.name from public.shops d where d.type = 'depot' limit 1)
      from public.shop_payments pay
     where pay.shop_id = p_shop_id
       and private.dhaka_date(pay.received_at) between p_from and p_to
    union all
    select pay.received_at, private.dhaka_date(pay.received_at), pay.method::text,
           'in', pay.amount_paisa, 'depot_payment_received', pay.payment_no::text, sh.name
      from public.shop_payments pay
      join public.shops sh on sh.id = pay.shop_id
     where exists (select 1 from public.shops dep where dep.id = p_shop_id and dep.type = 'depot')
       and private.dhaka_date(pay.received_at) between p_from and p_to
    union all
    select sup.paid_at, private.dhaka_date(sup.paid_at), sup.method::text,
           'out', sup.amount_paisa, 'paid_to_supplier', sup.payment_no::text, su.name
      from public.supplier_payments sup
      left join public.suppliers su on su.id = sup.supplier_id
     where sup.shop_id = p_shop_id
       and private.dhaka_date(sup.paid_at) between p_from and p_to
    union all
    select e.created_at, e.spent_on, 'cash', 'out', e.amount_paisa, 'expense', null, e.category
      from public.expenses e
     where e.shop_id = p_shop_id and e.voided_at is null
       and e.spent_on between p_from and p_to
    union all
    select r.decided_at, r.decided_business_date, 'cash', 'out', r.refund_total_paisa, 'refund',
           r.return_no::text, c.name
      from public.customer_returns r
      left join public.customers c on c.id = r.customer_id
     where r.shop_id = p_shop_id and r.status = 'approved' and r.refund_method = 'cash'
       and r.refund_total_paisa > 0
       and r.decided_business_date between p_from and p_to
  ) b (happened_at, business_date, journal, direction, amount_paisa, kind, ref, party)
  order by b.happened_at desc;
$$;

-- Vouchers redeemed in the period are a cost, before net profit (and before the
-- partnership split).
create or replace function public.shop_pnl(p_shop_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_shop public.shops;
  v_sales bigint;
  v_cogs bigint;
  v_ret_sales bigint;
  v_ret_cost bigint;
  v_expenses bigint;
  v_vouchers bigint;
  v_gross bigint;
  v_net bigint;
  v_pct numeric;
  v_depot bigint;
begin
  select * into v_shop from public.shops where id = p_shop_id;
  if v_shop.id is null or v_shop.type = 'depot'
     or not (private.is_admin() and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;

  select coalesce(sum(line_total_paisa), 0), coalesce(sum(qty::bigint * unit_cost_paisa), 0)
  into v_sales, v_cogs
  from public.sale_items where shop_id = p_shop_id and business_date between p_from and p_to;

  select coalesce(sum(ri.qty::bigint * ri.unit_price_paisa), 0), coalesce(sum(ri.qty::bigint * ri.unit_cost_paisa), 0)
  into v_ret_sales, v_ret_cost
  from public.customer_return_items ri join public.customer_returns r on r.id = ri.return_id
  where r.shop_id = p_shop_id and r.status = 'approved' and r.decided_business_date between p_from and p_to;

  select coalesce(sum(amount_paisa), 0) into v_expenses
  from public.expenses where shop_id = p_shop_id and voided_at is null and spent_on between p_from and p_to;

  select coalesce(sum(amount_paisa), 0) into v_vouchers
  from public.sale_payments where shop_id = p_shop_id and method::text = 'voucher' and business_date between p_from and p_to;

  v_gross := (v_sales - v_ret_sales) - (v_cogs - v_ret_cost);
  v_net := v_gross - v_expenses - v_vouchers;

  if v_shop.type = 'partnership' then
    v_pct := (private.rule('partnership_profit_share_pct', p_shop_id) #>> '{}')::numeric;
    if v_pct is not null then
      v_depot := round(v_net * v_pct / 100)::bigint;
    end if;
  end if;

  return jsonb_build_object(
    'shop_type', v_shop.type,
    'sales_paisa', v_sales, 'returns_paisa', v_ret_sales, 'net_sales_paisa', v_sales - v_ret_sales,
    'cogs_paisa', v_cogs - v_ret_cost, 'gross_profit_paisa', v_gross,
    'expenses_paisa', v_expenses, 'vouchers_paisa', v_vouchers, 'net_profit_paisa', v_net,
    'share_pct', v_pct, 'depot_share_paisa', v_depot,
    'partner_share_paisa', case when v_depot is null then null else v_net - v_depot end
  );
end $$;

-- ---------------------------------------------------------------------------
-- Demo data: companies survive a wipe; the seed fills in the new features
-- ---------------------------------------------------------------------------

create or replace function private.demo_wipe()
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_depot uuid := private.depot_id();
  v_tables text;
begin
  select string_agg(format('public.%I', t.tablename), ', ')
    into v_tables
    from pg_tables t
   where t.schemaname = 'public' and t.tablename not in ('shops', 'profiles', 'business_rules', 'companies');
  execute 'truncate ' || v_tables || ', private.doc_counters, private.stock_locks restart identity cascade';
  delete from public.business_rules where shop_id is not null;
  -- Profiles go with their login (on delete cascade). Depot admins stay.
  delete from auth.users u
   where u.id in (select p.user_id from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot);
  delete from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot;
  delete from public.shops s where s.id <> v_depot;
end $fn$;

alter function private.demo_seed() rename to demo_seed_base;

create function private.demo_seed()
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_sonapur uuid := '10000000-0000-4000-b000-000000000001';
  v_admin uuid := '00000000-0000-4000-a000-000000000011';
  v_customer uuid;
begin
  perform private.demo_seed_base();

  -- The depot catalogue split across the companies, in the order they were added.
  with ranked as (
    select p.id, ntile(3) over (order by p.created_at, p.name) as n
      from public.products p where p.owner_shop_id = private.depot_id()
  )
  update public.products p
     set company_id = (select c.id from public.companies c where c.is_active order by c.created_at, c.name offset r.n - 1 limit 1)
    from ranked r where r.id = p.id;

  -- Shops opened at different times, so "Opened on" reads like a real list.
  update public.shops s set created_at = now() - make_interval(days => x.days)
    from (values ('sonapur', 730), ('feni', 540), ('kabirhat', 420), ('companiganj', 210),
                 ('begumganj', 365), ('chatkhil', 300), ('senbag', 250), ('hatiya', 900)) x (code, days)
   where s.code = x.code;

  -- Two gift vouchers waiting to be used at Sonapur.
  insert into public.vouchers (shop_id, code, amount_paisa, expires_on, note, created_by) values
    (v_sonapur, 'NEWYEAR2', 20000, private.dhaka_date() + 30, 'New year offer', v_admin),
    (v_sonapur, 'THANKYU5', 50000, null, 'Thank-you gift for a regular', v_admin);

  -- One Sonapur customer paid ৳150 in advance: store credit.
  select c.id into v_customer from public.customers c
   where c.shop_id = v_sonapur and c.is_active and private.customer_due(c.id) = 0
   order by c.name limit 1;
  if v_customer is not null then
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000012', true);
    perform public.record_customer_payment(v_customer, 'cash', 15000, 'ADVANCE', true);
  end if;
end $fn$;

-- ---------------------------------------------------------------------------
-- Grants: RPCs for signed-in users only; helpers for nobody
-- ---------------------------------------------------------------------------

revoke execute on function private.demo_seed() from public, anon, authenticated;
revoke execute on function private.voucher_for(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.save_company(uuid, text, boolean) from public, anon;
revoke execute on function public.upsert_product(uuid, uuid, text, text, text, bigint, bigint, bigint, integer, boolean, uuid) from public, anon;
revoke execute on function public.stock_by_company(uuid) from public, anon;
revoke execute on function public.record_customer_payment(uuid, public.collect_method, bigint, text, boolean) from public, anon;
revoke execute on function public.issue_voucher(uuid, bigint, date, text) from public, anon;
revoke execute on function public.void_voucher(uuid) from public, anon;
revoke execute on function public.check_voucher(uuid, text) from public, anon;
revoke execute on function public.checkout(uuid, uuid, public.price_type, uuid, jsonb, jsonb, jsonb, uuid, text) from public, anon;
grant execute on function public.save_company(uuid, text, boolean),
  public.upsert_product(uuid, uuid, text, text, text, bigint, bigint, bigint, integer, boolean, uuid),
  public.stock_by_company(uuid),
  public.record_customer_payment(uuid, public.collect_method, bigint, text, boolean),
  public.issue_voucher(uuid, bigint, date, text), public.void_voucher(uuid), public.check_voucher(uuid, text),
  public.checkout(uuid, uuid, public.price_type, uuid, jsonb, jsonb, jsonb, uuid, text)
  to authenticated, service_role;

notify pgrst, 'reload schema';
