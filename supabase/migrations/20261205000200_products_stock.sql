-- Phase 2: products, the stock ledger, purchases.

create type public.stock_bucket as enum ('saleable', 'returned', 'damaged');
create type public.movement_type as enum (
  'opening_stock', 'company_purchase', 'own_purchase', 'invoice_out', 'invoice_receive',
  'shortage_resolve', 'shop_return_out', 'shop_return_in', 'return_inspect', 'mark_damaged',
  'company_return', 'sale', 'incentive', 'customer_return', 'count_adjustment', 'purchase_void'
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  owner_shop_id uuid not null references public.shops (id),
  name text not null check (length(trim(name)) > 0),
  barcode text check (barcode is null or barcode ~ '^[0-9A-Za-z._-]{1,64}$'),
  unit text not null default 'pcs',
  purchase_price_paisa bigint not null check (purchase_price_paisa >= 0),
  wholesale_price_paisa bigint not null check (wholesale_price_paisa >= 0),
  retail_price_paisa bigint not null check (retail_price_paisa >= 0),
  reorder_level integer check (reorder_level is null or reorder_level >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (owner_shop_id, barcode)
);
create index products_owner_idx on public.products (owner_shop_id);
create index products_barcode_idx on public.products (barcode);

create table public.product_price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  purchase_price_paisa bigint not null,
  wholesale_price_paisa bigint not null,
  retail_price_paisa bigint not null,
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index product_price_history_idx on public.product_price_history (product_id, effective_from desc);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  product_id uuid not null references public.products (id),
  bucket public.stock_bucket not null,
  qty integer not null check (qty <> 0),
  unit_cost_paisa bigint not null check (unit_cost_paisa >= 0),
  type public.movement_type not null,
  ref_table text,
  ref_id uuid,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index stock_movements_balance_idx on public.stock_movements (shop_id, product_id, bucket);
create index stock_movements_ref_idx on public.stock_movements (ref_table, ref_id);
create index stock_movements_time_idx on public.stock_movements (shop_id, created_at);

-- One lock row per shop+product; every RPC that removes stock locks it first.
create table private.stock_locks (
  shop_id uuid not null references public.shops (id),
  product_id uuid not null references public.products (id),
  primary key (shop_id, product_id)
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_no bigint not null,
  shop_id uuid not null references public.shops (id),
  kind text not null check (kind in ('company', 'own')),
  supplier_name text,
  supplier_invoice_no text,
  total_paisa bigint not null check (total_paisa >= 0),
  note text,
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, purchase_no)
);
create index purchases_shop_idx on public.purchases (shop_id, created_at desc);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  unit_cost_paisa bigint not null check (unit_cost_paisa >= 0),
  line_total_paisa bigint not null,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index purchase_items_purchase_idx on public.purchase_items (purchase_id);

-- Movements are never updated or deleted (CLAUDE.md rule 2).
create function private.forbid_change()
returns trigger language plpgsql as $$
begin
  perform private.fail('IMMUTABLE', tg_table_name);
  return null;
end $$;
create trigger stock_movements_immutable before update or delete on public.stock_movements
  for each row execute function private.forbid_change();

create function private.track_price_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT'
     or new.purchase_price_paisa <> old.purchase_price_paisa
     or new.wholesale_price_paisa <> old.wholesale_price_paisa
     or new.retail_price_paisa <> old.retail_price_paisa then
    insert into public.product_price_history
      (product_id, purchase_price_paisa, wholesale_price_paisa, retail_price_paisa, created_by)
    values (new.id, new.purchase_price_paisa, new.wholesale_price_paisa, new.retail_price_paisa, auth.uid());
  end if;
  return new;
end $$;
create trigger products_price_history after insert or update on public.products
  for each row execute function private.track_price_history();

-- ---------------------------------------------------------------------------
-- Stock helpers
-- ---------------------------------------------------------------------------

-- D11 applies to products owned by own-business shops.
create function private.can_see_product(p_owner_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_owner_shop_id = private.depot_id()
      or (p_owner_shop_id = private.my_shop_id() and private.can_read_shop(p_owner_shop_id))
      or (private.is_depot_admin() and private.depot_full_view(p_owner_shop_id))
$$;

create function private.can_see_product_id(p_product_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.can_see_product(p.owner_shop_id) from public.products p where p.id = p_product_id), false)
$$;

-- Locks shop+product rows in a fixed order (no deadlocks between multi-line RPCs).
create function private.lock_stock(p_shop_id uuid, p_product_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into private.stock_locks (shop_id, product_id)
  select p_shop_id, pid from unnest(p_product_ids) pid
  on conflict do nothing;
  perform 1 from private.stock_locks
  where shop_id = p_shop_id and product_id = any (p_product_ids)
  order by product_id
  for update;
end $$;

create function private.qty(p_shop_id uuid, p_product_id uuid, p_bucket public.stock_bucket default 'saleable')
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(qty), 0)::int from public.stock_movements
  where shop_id = p_shop_id and product_id = p_product_id and bucket = p_bucket
$$;

-- Perpetual weighted average: outbound movements are written at the current
-- average, so value / qty of all movements in a bucket is the average cost.
create function private.avg_cost(p_shop_id uuid, p_product_id uuid, p_bucket public.stock_bucket default 'saleable')
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select case when sum(m.qty) > 0
                 then round(sum(m.qty::numeric * m.unit_cost_paisa) / sum(m.qty))::bigint end
     from public.stock_movements m
     where m.shop_id = p_shop_id and m.product_id = p_product_id and m.bucket = p_bucket),
    (select m.unit_cost_paisa from public.stock_movements m
     where m.shop_id = p_shop_id and m.product_id = p_product_id and m.qty > 0
     order by m.created_at desc limit 1),
    (select case when s.type = 'depot' or p.owner_shop_id = s.id then p.purchase_price_paisa
                 else p.wholesale_price_paisa end
     from public.products p, public.shops s where p.id = p_product_id and s.id = p_shop_id),
    0
  )
$$;

create function private.move(
  p_shop_id uuid, p_product_id uuid, p_bucket public.stock_bucket, p_qty integer,
  p_unit_cost bigint, p_type public.movement_type, p_ref_table text, p_ref_id uuid, p_note text default null
) returns void language sql security definer set search_path = '' as $$
  insert into public.stock_movements
    (shop_id, product_id, bucket, qty, unit_cost_paisa, type, ref_table, ref_id, note, created_by)
  values (p_shop_id, p_product_id, p_bucket, p_qty, p_unit_cost, p_type, p_ref_table, p_ref_id, p_note, auth.uid())
$$;

-- Removes stock at the current average cost. Caller must hold lock_stock.
create function private.take(
  p_shop_id uuid, p_product_id uuid, p_qty integer, p_type public.movement_type,
  p_ref_table text, p_ref_id uuid, p_bucket public.stock_bucket default 'saleable'
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_available int := private.qty(p_shop_id, p_product_id, p_bucket);
  v_cost bigint;
begin
  if p_qty <= 0 then
    perform private.fail('INVALID_QTY');
  end if;
  if v_available < p_qty then
    perform private.fail('INSUFFICIENT_STOCK', 'available=' || v_available || ' product=' || p_product_id);
  end if;
  v_cost := private.avg_cost(p_shop_id, p_product_id, p_bucket);
  perform private.move(p_shop_id, p_product_id, p_bucket, -p_qty, v_cost, p_type, p_ref_table, p_ref_id);
  return v_cost;
end $$;

-- Products the caller may sell / stock at a shop: depot products + the shop's own.
create function private.product_for_shop(p_product_id uuid, p_shop_id uuid)
returns public.products language plpgsql stable security definer set search_path = '' as $$
declare
  v_p public.products;
begin
  select * into v_p from public.products where id = p_product_id;
  if v_p.id is null or not (v_p.owner_shop_id = private.depot_id() or v_p.owner_shop_id = p_shop_id) then
    perform private.fail('NOT_FOUND', 'product ' || coalesce(p_product_id::text, ''));
  end if;
  return v_p;
end $$;

-- Normalises [{product_id, qty, ...}] into one row per product.
create function private.json_items(p_items jsonb)
returns table (product_id uuid, qty integer)
language plpgsql immutable as $$
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e
             where coalesce((e ->> 'qty')::numeric, 0) <= 0
                or (e ->> 'qty')::numeric <> trunc((e ->> 'qty')::numeric)) then
    perform private.fail('INVALID_QTY');
  end if;
  return query
    select (e ->> 'product_id')::uuid, sum((e ->> 'qty')::int)::int
    from jsonb_array_elements(p_items) e
    group by 1;
end $$;

-- ---------------------------------------------------------------------------
-- Views and RLS
-- ---------------------------------------------------------------------------

create view public.stock_balances with (security_invoker = true) as
select
  m.shop_id,
  m.product_id,
  coalesce(sum(m.qty) filter (where m.bucket = 'saleable'), 0)::int as saleable_qty,
  coalesce(sum(m.qty) filter (where m.bucket = 'returned'), 0)::int as returned_qty,
  coalesce(sum(m.qty) filter (where m.bucket = 'damaged'), 0)::int as damaged_qty,
  coalesce(sum(m.qty::bigint * m.unit_cost_paisa) filter (where m.bucket = 'saleable'), 0)::bigint as saleable_value_paisa
from public.stock_movements m
group by m.shop_id, m.product_id;

alter table public.products enable row level security;
alter table public.product_price_history enable row level security;
alter table public.stock_movements enable row level security;
alter table private.stock_locks enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;

create policy products_select on public.products for select to authenticated
  using (private.can_see_product(owner_shop_id));

create policy product_price_history_select on public.product_price_history for select to authenticated
  using (private.is_admin() and private.can_see_product_id(product_id));

create policy stock_movements_select on public.stock_movements for select to authenticated
  using (private.can_read_shop(shop_id) and private.can_see_product_id(product_id));

create policy purchases_select on public.purchases for select to authenticated
  using (private.can_read_shop_admin(shop_id) and private.can_read_shop_private(shop_id));

create policy purchase_items_select on public.purchase_items for select to authenticated
  using (exists (select 1 from public.purchases p where p.id = purchase_id));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create function public.upsert_product(
  p_id uuid, p_owner_shop_id uuid, p_name text, p_barcode text, p_unit text,
  p_purchase_price_paisa bigint, p_wholesale_price_paisa bigint, p_retail_price_paisa bigint,
  p_reorder_level integer default null, p_is_active boolean default true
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

  -- A shop's own barcode may not shadow a depot product at the counter.
  if v_barcode is not null and v_owner.type <> 'depot' and exists (
       select 1 from public.products where owner_shop_id = private.depot_id() and barcode = v_barcode) then
    perform private.fail('DUPLICATE_BARCODE');
  end if;

  begin
    if v_old.id is null then
      insert into public.products (owner_shop_id, name, barcode, unit, purchase_price_paisa,
        wholesale_price_paisa, retail_price_paisa, reorder_level, is_active, created_by)
      values (v_owner.id, trim(p_name), v_barcode, coalesce(nullif(trim(p_unit), ''), 'pcs'),
        p_purchase_price_paisa, p_wholesale_price_paisa, p_retail_price_paisa, p_reorder_level,
        coalesce(p_is_active, true), auth.uid())
      returning id into v_id;
    else
      update public.products set name = trim(p_name), barcode = v_barcode,
        unit = coalesce(nullif(trim(p_unit), ''), 'pcs'),
        purchase_price_paisa = p_purchase_price_paisa, wholesale_price_paisa = p_wholesale_price_paisa,
        retail_price_paisa = p_retail_price_paisa, reorder_level = p_reorder_level,
        is_active = coalesce(p_is_active, true), updated_at = now()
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

-- Company purchase (depot) or own purchase (own-business shop).
create function public.create_purchase(
  p_shop_id uuid, p_supplier_name text, p_supplier_invoice_no text, p_items jsonb, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_id uuid;
  v_no bigint;
  v_total bigint := 0;
  v_kind text;
  v_item record;
  v_product public.products;
begin
  select * into v_shop from public.shops where id = p_shop_id;
  if v_shop.id is null then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  v_me := private.assert_can_write(p_shop_id);
  if v_shop.type = 'depot' and v_me.role = 'depot_admin' then
    v_kind := 'company';
  elsif v_shop.type = 'own_business' and v_me.role = 'shop_admin' then
    v_kind := 'own';
  else
    perform private.fail('NOT_PERMITTED');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;

  v_no := private.next_no(p_shop_id, 'purchase');
  insert into public.purchases (purchase_no, shop_id, kind, supplier_name, supplier_invoice_no, total_paisa, note, created_by)
  values (v_no, p_shop_id, v_kind, nullif(trim(p_supplier_name), ''), nullif(trim(p_supplier_invoice_no), ''), 0, p_note, auth.uid())
  returning id into v_id;

  for v_item in
    select (e ->> 'product_id')::uuid as product_id, (e ->> 'qty')::numeric as qty,
           (e ->> 'unit_cost_paisa')::numeric as unit_cost
    from jsonb_array_elements(p_items) e
  loop
    if v_item.qty is null or v_item.qty <= 0 or v_item.qty <> trunc(v_item.qty) then
      perform private.fail('INVALID_QTY');
    end if;
    if v_item.unit_cost is null or v_item.unit_cost < 0 or v_item.unit_cost <> trunc(v_item.unit_cost) then
      perform private.fail('INVALID_AMOUNT');
    end if;
    select * into v_product from public.products where id = v_item.product_id;
    if v_product.id is null or v_product.owner_shop_id <> p_shop_id then
      perform private.fail('NOT_FOUND', 'product ' || coalesce(v_item.product_id::text, ''));
    end if;
    insert into public.purchase_items (purchase_id, product_id, qty, unit_cost_paisa, line_total_paisa, created_by)
    values (v_id, v_item.product_id, v_item.qty::int, v_item.unit_cost::bigint,
            v_item.qty::bigint * v_item.unit_cost::bigint, auth.uid());
    perform private.move(p_shop_id, v_item.product_id, 'saleable', v_item.qty::int, v_item.unit_cost::bigint,
      case when v_kind = 'company' then 'company_purchase' else 'own_purchase' end::public.movement_type,
      'purchases', v_id);
    v_total := v_total + v_item.qty::bigint * v_item.unit_cost::bigint;
  end loop;

  update public.purchases set total_paisa = v_total where id = v_id;
  perform private.audit('create', 'purchase', v_id, p_shop_id, null,
    jsonb_build_object('purchase_no', v_no, 'total_paisa', v_total, 'items', p_items));
  return jsonb_build_object('id', v_id, 'purchase_no', v_no, 'total_paisa', v_total);
end $$;

-- A purchase is never edited; voiding writes reversing movements.
create function public.void_purchase(p_purchase_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.purchases;
  v_me public.profiles;
  v_item record;
begin
  select * into v_p from public.purchases where id = p_purchase_id for update;
  if v_p.id is null then
    perform private.fail('NOT_FOUND', 'purchase');
  end if;
  v_me := private.assert_can_write(v_p.shop_id);
  if not ((v_p.kind = 'company' and v_me.role = 'depot_admin') or (v_p.kind = 'own' and v_me.role = 'shop_admin')) then
    perform private.fail('NOT_PERMITTED');
  end if;
  if v_p.voided_at is not null then
    perform private.fail('ALREADY_VOIDED');
  end if;
  perform private.lock_stock(v_p.shop_id, array(select distinct product_id from public.purchase_items where purchase_id = v_p.id));
  for v_item in select product_id, sum(qty)::int as qty from public.purchase_items where purchase_id = v_p.id group by product_id loop
    perform private.take(v_p.shop_id, v_item.product_id, v_item.qty, 'purchase_void', 'purchases', v_p.id);
  end loop;
  update public.purchases set voided_at = now(), voided_by = auth.uid(), void_reason = p_reason where id = v_p.id;
  perform private.audit('void', 'purchase', v_p.id, v_p.shop_id, to_jsonb(v_p),
    jsonb_build_object('voided', true, 'reason', p_reason));
end $$;

-- CSV import: products for an owner shop, with optional opening stock there.
-- rows: [{name, barcode, unit, purchase_price_paisa, wholesale_price_paisa, retail_price_paisa, reorder_level, opening_qty}]
create function public.import_products(p_owner_shop_id uuid, p_rows jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_owner public.shops;
  v_row jsonb;
  v_i int := 0;
  v_results jsonb := '[]';
  v_errors int := 0;
  v_existing public.products;
  v_id uuid;
  v_msg text;
begin
  select * into v_owner from public.shops where id = p_owner_shop_id;
  v_me := private.assert_can_write(p_owner_shop_id);
  if not ((v_owner.type = 'depot' and v_me.role = 'depot_admin') or (v_owner.type = 'own_business' and v_me.role = 'shop_admin')) then
    perform private.fail('NOT_PERMITTED');
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_msg := null;
    if coalesce(trim(v_row ->> 'name'), '') = '' then
      v_msg := 'MISSING_NAME';
    elsif coalesce(v_row ->> 'purchase_price_paisa', '') !~ '^\d+$'
       or coalesce(v_row ->> 'wholesale_price_paisa', '') !~ '^\d+$'
       or coalesce(v_row ->> 'retail_price_paisa', '') !~ '^\d+$' then
      v_msg := 'INVALID_AMOUNT';
    elsif coalesce(v_row ->> 'opening_qty', '0') !~ '^\d+$' then
      v_msg := 'INVALID_QTY';
    elsif nullif(v_row ->> 'barcode', '') is not null
      and (select count(*) from jsonb_array_elements(p_rows) r where r ->> 'barcode' = v_row ->> 'barcode') > 1 then
      v_msg := 'DUPLICATE_BARCODE';
    end if;

    select * into v_existing from public.products
    where owner_shop_id = p_owner_shop_id and barcode = nullif(trim(v_row ->> 'barcode'), '');

    if v_msg is not null then
      v_errors := v_errors + 1;
    end if;
    v_results := v_results || jsonb_build_object('row', v_i, 'error', v_msg,
      'action', case when v_existing.id is null then 'create' else 'update' end);
  end loop;

  if p_dry_run or v_errors > 0 then
    return jsonb_build_object('ok', v_errors = 0, 'applied', false, 'rows', v_results);
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    select id into v_id from public.products
    where owner_shop_id = p_owner_shop_id and barcode = nullif(trim(v_row ->> 'barcode'), '');
    v_id := public.upsert_product(v_id, p_owner_shop_id, v_row ->> 'name', v_row ->> 'barcode',
      v_row ->> 'unit', (v_row ->> 'purchase_price_paisa')::bigint, (v_row ->> 'wholesale_price_paisa')::bigint,
      (v_row ->> 'retail_price_paisa')::bigint, nullif(v_row ->> 'reorder_level', '')::int, true);
    if coalesce((v_row ->> 'opening_qty')::int, 0) > 0 then
      perform private.move(p_owner_shop_id, v_id, 'saleable', (v_row ->> 'opening_qty')::int,
        (v_row ->> 'purchase_price_paisa')::bigint, 'opening_stock', 'import', null);
    end if;
  end loop;
  perform private.audit('import', 'product', null, p_owner_shop_id, null,
    jsonb_build_object('rows', jsonb_array_length(p_rows)));
  return jsonb_build_object('ok', true, 'applied', true, 'rows', v_results);
end $$;

-- Opening stock of existing products at any shop (go-live count).
-- rows: [{barcode | product_id, qty, unit_cost_paisa?}]
create function public.import_opening_stock(p_shop_id uuid, p_rows jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_row jsonb;
  v_i int := 0;
  v_results jsonb := '[]';
  v_errors int := 0;
  v_product public.products;
  v_msg text;
  v_cost bigint;
begin
  select * into v_shop from public.shops where id = p_shop_id;
  v_me := private.assert_can_write(p_shop_id);
  if not (v_me.role = 'depot_admin' or (v_shop.type = 'own_business' and v_me.role = 'shop_admin')) then
    perform private.fail('NOT_PERMITTED');
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_msg := null;
    v_product := null;
    if nullif(v_row ->> 'product_id', '') is not null then
      select * into v_product from public.products where id = (v_row ->> 'product_id')::uuid;
    else
      select * into v_product from public.products
      where barcode = nullif(trim(v_row ->> 'barcode'), '')
        and owner_shop_id in (private.depot_id(), p_shop_id)
      order by (owner_shop_id = private.depot_id()) desc limit 1;
    end if;
    if v_product.id is null or v_product.owner_shop_id not in (private.depot_id(), p_shop_id) then
      v_msg := 'PRODUCT_NOT_FOUND';
    elsif coalesce(v_row ->> 'qty', '') !~ '^\d+$' or (v_row ->> 'qty')::int <= 0 then
      v_msg := 'INVALID_QTY';
    elsif coalesce(v_row ->> 'unit_cost_paisa', '0') !~ '^\d+$' then
      v_msg := 'INVALID_AMOUNT';
    end if;
    if v_msg is not null then
      v_errors := v_errors + 1;
    end if;
    v_results := v_results || jsonb_build_object('row', v_i, 'error', v_msg, 'product_id', v_product.id,
      'name', v_product.name);
  end loop;

  if p_dry_run or v_errors > 0 then
    return jsonb_build_object('ok', v_errors = 0, 'applied', false, 'rows', v_results);
  end if;

  v_i := 0;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    select * into v_product from public.products
    where id = (v_results -> (v_i - 1) ->> 'product_id')::uuid;
    v_cost := coalesce(nullif(v_row ->> 'unit_cost_paisa', '')::bigint,
      case when v_shop.type = 'depot' or v_product.owner_shop_id = p_shop_id
           then v_product.purchase_price_paisa else v_product.wholesale_price_paisa end);
    perform private.move(p_shop_id, v_product.id, 'saleable', (v_row ->> 'qty')::int, v_cost,
      'opening_stock', 'import', null);
  end loop;
  perform private.audit('opening_stock', 'stock', null, p_shop_id, null,
    jsonb_build_object('rows', jsonb_array_length(p_rows)));
  return jsonb_build_object('ok', true, 'applied', true, 'rows', v_results);
end $$;

-- Products at or below their reorder level at a shop (RLS applies).
create function public.low_stock(p_shop_id uuid)
returns table (product_id uuid, name text, barcode text, saleable_qty integer, reorder_level integer)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.name, p.barcode, coalesce(b.saleable_qty, 0),
         coalesce(p.reorder_level, (private.rule('default_reorder_level', p_shop_id) #>> '{}')::int)
  from public.products p
  left join public.stock_balances b on b.product_id = p.id and b.shop_id = p_shop_id
  where p.is_active
    and p.owner_shop_id in (private.depot_id(), p_shop_id)
    and coalesce(b.saleable_qty, 0) <= coalesce(p.reorder_level, (private.rule('default_reorder_level', p_shop_id) #>> '{}')::int)
    and (p.owner_shop_id = p_shop_id or exists (select 1 from public.stock_movements m where m.shop_id = p_shop_id and m.product_id = p.id))
  order by coalesce(b.saleable_qty, 0), p.name
$$;
