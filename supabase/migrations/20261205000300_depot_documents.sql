-- Phases 3 and 4: depot invoices, shortages, returns, damaged goods, company
-- returns, shop ledger and payments.
-- R1: due is added at receipt, for the received quantity (on-arrival invoices).
-- R2: shop returns are credited in full, damaged included, at the invoice price.
-- R3: billing mode is saved on every invoice.

create type public.invoice_status as enum ('sent', 'received', 'received_with_shortage');
create type public.billing_mode as enum ('on_arrival', 'after_sale');
create type public.ledger_type as enum ('invoice', 'return', 'payment', 'adjustment');
create type public.shop_payment_method as enum ('cash', 'bkash', 'nagad', 'rocket', 'bank');

create table public.depot_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no bigint not null,
  depot_shop_id uuid not null references public.shops (id),
  shop_id uuid not null references public.shops (id),
  status public.invoice_status not null default 'sent',
  billing_mode public.billing_mode not null,
  total_paisa bigint not null default 0,
  received_total_paisa bigint,
  note text,
  received_at timestamptz,
  received_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (depot_shop_id, invoice_no)
);
create index depot_invoices_shop_idx on public.depot_invoices (shop_id, created_at desc);

create table public.depot_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.depot_invoices (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  unit_price_paisa bigint not null check (unit_price_paisa >= 0),
  unit_cost_paisa bigint not null check (unit_cost_paisa >= 0),
  line_total_paisa bigint not null,
  received_qty integer check (received_qty is null or (received_qty >= 0 and received_qty <= qty)),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index depot_invoice_items_invoice_idx on public.depot_invoice_items (invoice_id);

create table public.invoice_shortages (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.depot_invoices (id),
  invoice_item_id uuid not null references public.depot_invoice_items (id),
  shop_id uuid not null references public.shops (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  note text,
  resolution text check (resolution in ('restock', 'write_off')),
  resolution_note text,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index invoice_shortages_open_idx on public.invoice_shortages (shop_id) where resolution is null;

create table public.shop_returns (
  id uuid primary key default gen_random_uuid(),
  return_no bigint not null,
  shop_id uuid not null references public.shops (id),
  depot_shop_id uuid not null references public.shops (id),
  status text not null default 'pending' check (status in ('pending', 'inspected')),
  credit_total_paisa bigint not null default 0,
  note text,
  inspected_at timestamptz,
  inspected_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, return_no)
);
create index shop_returns_shop_idx on public.shop_returns (shop_id, created_at desc);

create table public.shop_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.shop_returns (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  condition text not null check (condition in ('good', 'damaged')),
  unit_credit_paisa bigint not null check (unit_credit_paisa >= 0),
  credit_billing_mode public.billing_mode not null,
  shop_unit_cost_paisa bigint not null,
  depot_unit_cost_paisa bigint not null,
  restocked_qty integer,
  damaged_qty integer,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index shop_return_items_return_idx on public.shop_return_items (return_id);

create table public.damage_marks (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  unit_cost_paisa bigint not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index damage_marks_shop_idx on public.damage_marks (shop_id, created_at desc);

create table public.company_returns (
  id uuid primary key default gen_random_uuid(),
  return_no bigint not null,
  depot_shop_id uuid not null references public.shops (id),
  supplier_name text,
  total_cost_paisa bigint not null default 0,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table public.company_return_items (
  id uuid primary key default gen_random_uuid(),
  company_return_id uuid not null references public.company_returns (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  unit_cost_paisa bigint not null,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- + owed by the shop to the depot, − paid / credited. Balance due = sum.
create table public.shop_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  shop_id uuid not null references public.shops (id),
  type public.ledger_type not null,
  amount_paisa bigint not null check (amount_paisa <> 0),
  ref_table text,
  ref_id uuid,
  note text,
  entry_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index shop_ledger_shop_idx on public.shop_ledger_entries (shop_id, entry_at, created_at);
create trigger shop_ledger_immutable before update or delete on public.shop_ledger_entries
  for each row execute function private.forbid_change();

create table public.shop_payments (
  id uuid primary key default gen_random_uuid(),
  payment_no bigint not null,
  shop_id uuid not null references public.shops (id),
  method public.shop_payment_method not null,
  amount_paisa bigint not null check (amount_paisa > 0),
  reference text,
  note text,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index shop_payments_shop_idx on public.shop_payments (shop_id, received_at desc);

alter table public.depot_invoices enable row level security;
alter table public.depot_invoice_items enable row level security;
alter table public.invoice_shortages enable row level security;
alter table public.shop_returns enable row level security;
alter table public.shop_return_items enable row level security;
alter table public.damage_marks enable row level security;
alter table public.company_returns enable row level security;
alter table public.company_return_items enable row level security;
alter table public.shop_ledger_entries enable row level security;
alter table public.shop_payments enable row level security;

create policy depot_invoices_select on public.depot_invoices for select to authenticated
  using (private.can_read_shop_admin(shop_id));
create policy depot_invoice_items_select on public.depot_invoice_items for select to authenticated
  using (exists (select 1 from public.depot_invoices i where i.id = invoice_id));
create policy invoice_shortages_select on public.invoice_shortages for select to authenticated
  using (private.can_read_shop_admin(shop_id));
create policy shop_returns_select on public.shop_returns for select to authenticated
  using (private.can_read_shop_admin(shop_id));
create policy shop_return_items_select on public.shop_return_items for select to authenticated
  using (exists (select 1 from public.shop_returns r where r.id = return_id));
create policy damage_marks_select on public.damage_marks for select to authenticated
  using (private.can_read_shop_admin(shop_id) and private.can_see_product_id(product_id));
create policy company_returns_select on public.company_returns for select to authenticated
  using (private.is_depot_admin());
create policy company_return_items_select on public.company_return_items for select to authenticated
  using (private.is_depot_admin());
create policy shop_ledger_select on public.shop_ledger_entries for select to authenticated
  using (private.can_read_shop_admin(shop_id));
create policy shop_payments_select on public.shop_payments for select to authenticated
  using (private.can_read_shop_admin(shop_id));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.require_depot_admin()
returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
begin
  v_me := private.assert_can_write(private.depot_id());
  if v_me.role <> 'depot_admin' then
    perform private.fail('NOT_PERMITTED');
  end if;
  return v_me;
end $$;

create function private.require_shop_admin(p_shop_id uuid)
returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
begin
  v_me := private.assert_can_write(p_shop_id);
  if v_me.role <> 'shop_admin' or v_me.shop_id <> p_shop_id then
    perform private.fail('NOT_PERMITTED');
  end if;
  return v_me;
end $$;

create function private.ledger(
  p_shop_id uuid, p_type public.ledger_type, p_amount bigint, p_ref_table text, p_ref_id uuid,
  p_note text default null, p_entry_at timestamptz default now()
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_amount <> 0 then
    insert into public.shop_ledger_entries (shop_id, type, amount_paisa, ref_table, ref_id, note, entry_at, created_by)
    values (p_shop_id, p_type, p_amount, p_ref_table, p_ref_id, p_note, coalesce(p_entry_at, now()), auth.uid());
  end if;
end $$;

create function private.shop_due(p_shop_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_paisa), 0)::bigint from public.shop_ledger_entries where shop_id = p_shop_id
$$;

-- ---------------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------------

create function public.create_depot_invoice(p_shop_id uuid, p_items jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_depot uuid := private.depot_id();
  v_shop public.shops;
  v_mode public.billing_mode;
  v_id uuid;
  v_no bigint;
  v_item record;
  v_product public.products;
  v_cost bigint;
  v_total bigint := 0;
begin
  perform private.require_depot_admin();
  select * into v_shop from public.shops where id = p_shop_id;
  if v_shop.id is null or v_shop.type = 'depot' then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if not v_shop.is_active then
    perform private.fail('SHOP_INACTIVE');
  end if;

  v_mode := case when v_shop.type = 'own_business' then 'on_arrival'
                 else coalesce(private.rule_text('partnership_billing_mode', v_shop.id), 'after_sale') end;

  perform private.lock_stock(v_depot, array(select product_id from private.json_items(p_items)));

  v_no := private.next_no(v_depot, 'invoice');
  insert into public.depot_invoices (invoice_no, depot_shop_id, shop_id, billing_mode, note, created_by)
  values (v_no, v_depot, p_shop_id, v_mode, p_note, auth.uid()) returning id into v_id;

  for v_item in select * from private.json_items(p_items) order by product_id loop
    select * into v_product from public.products where id = v_item.product_id;
    if v_product.id is null or v_product.owner_shop_id <> v_depot or not v_product.is_active then
      perform private.fail('NOT_FOUND', 'product ' || v_item.product_id);
    end if;
    v_cost := private.take(v_depot, v_product.id, v_item.qty, 'invoice_out', 'depot_invoices', v_id);
    insert into public.depot_invoice_items (invoice_id, product_id, qty, unit_price_paisa, unit_cost_paisa, line_total_paisa, created_by)
    values (v_id, v_product.id, v_item.qty, v_product.wholesale_price_paisa, v_cost,
            v_item.qty::bigint * v_product.wholesale_price_paisa, auth.uid());
    v_total := v_total + v_item.qty::bigint * v_product.wholesale_price_paisa;
  end loop;

  update public.depot_invoices set total_paisa = v_total where id = v_id;
  perform private.audit('create', 'depot_invoice', v_id, p_shop_id, null,
    jsonb_build_object('invoice_no', v_no, 'total_paisa', v_total, 'billing_mode', v_mode, 'items', p_items));
  return jsonb_build_object('id', v_id, 'invoice_no', v_no, 'total_paisa', v_total);
end $$;

-- p_items: [{item_id, received_qty}]; items left out are received in full.
create function public.confirm_invoice_receipt(p_invoice_id uuid, p_items jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.depot_invoices;
  v_item public.depot_invoice_items;
  v_received int;
  v_received_total bigint := 0;
  v_short boolean := false;
begin
  select * into v_inv from public.depot_invoices where id = p_invoice_id for update;
  if v_inv.id is null then
    perform private.fail('NOT_FOUND', 'invoice');
  end if;
  perform private.require_shop_admin(v_inv.shop_id);
  if v_inv.status <> 'sent' then
    perform private.fail('ALREADY_RECEIVED');
  end if;

  for v_item in select * from public.depot_invoice_items where invoice_id = v_inv.id order by id loop
    select (e ->> 'received_qty')::int into v_received
    from jsonb_array_elements(coalesce(p_items, '[]')) e
    where (e ->> 'item_id')::uuid = v_item.id;
    v_received := coalesce(v_received, v_item.qty);
    if v_received < 0 or v_received > v_item.qty then
      perform private.fail('INVALID_QTY');
    end if;
    update public.depot_invoice_items set received_qty = v_received where id = v_item.id;
    if v_received > 0 then
      perform private.move(v_inv.shop_id, v_item.product_id, 'saleable', v_received, v_item.unit_price_paisa,
        'invoice_receive', 'depot_invoices', v_inv.id);
    end if;
    if v_received < v_item.qty then
      v_short := true;
      insert into public.invoice_shortages (invoice_id, invoice_item_id, shop_id, product_id, qty, created_by)
      values (v_inv.id, v_item.id, v_inv.shop_id, v_item.product_id, v_item.qty - v_received, auth.uid());
    end if;
    v_received_total := v_received_total + v_received::bigint * v_item.unit_price_paisa;
  end loop;

  update public.depot_invoices
  set status = case when v_short then 'received_with_shortage' else 'received' end::public.invoice_status,
      received_total_paisa = v_received_total, received_at = now(), received_by = auth.uid()
  where id = v_inv.id;

  if v_inv.billing_mode = 'on_arrival' then
    perform private.ledger(v_inv.shop_id, 'invoice', v_received_total, 'depot_invoices', v_inv.id,
      'Invoice #' || v_inv.invoice_no);
  end if;

  perform private.audit('receive', 'depot_invoice', v_inv.id, v_inv.shop_id,
    jsonb_build_object('status', v_inv.status),
    jsonb_build_object('received_total_paisa', v_received_total, 'shortage', v_short, 'items', p_items));
  return jsonb_build_object('received_total_paisa', v_received_total, 'shortage', v_short);
end $$;

create function public.resolve_shortage(p_shortage_id uuid, p_resolution text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.invoice_shortages;
  v_item public.depot_invoice_items;
begin
  perform private.require_depot_admin();
  select * into v_s from public.invoice_shortages where id = p_shortage_id for update;
  if v_s.id is null then
    perform private.fail('NOT_FOUND', 'shortage');
  end if;
  if v_s.resolution is not null then
    perform private.fail('ALREADY_RESOLVED');
  end if;
  if p_resolution not in ('restock', 'write_off') then
    perform private.fail('INVALID_RESOLUTION');
  end if;
  select * into v_item from public.depot_invoice_items where id = v_s.invoice_item_id;
  if p_resolution = 'restock' then
    perform private.move(private.depot_id(), v_s.product_id, 'saleable', v_s.qty, v_item.unit_cost_paisa,
      'shortage_resolve', 'invoice_shortages', v_s.id);
  end if;
  update public.invoice_shortages set resolution = p_resolution, resolution_note = p_note,
    resolved_at = now(), resolved_by = auth.uid()
  where id = v_s.id;
  perform private.audit('resolve', 'invoice_shortage', v_s.id, v_s.shop_id, null,
    jsonb_build_object('resolution', p_resolution, 'qty', v_s.qty, 'note', p_note));
end $$;

-- ---------------------------------------------------------------------------
-- Returns and damaged goods
-- ---------------------------------------------------------------------------

-- p_items: [{product_id, qty, condition: good|damaged}]
create function public.create_shop_return(p_shop_id uuid, p_items jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_depot uuid := private.depot_id();
  v_shop public.shops;
  v_id uuid;
  v_no bigint;
  v_line record;
  v_shop_cost bigint;
  v_depot_cost bigint;
  v_price bigint;
  v_mode public.billing_mode;
  v_credit bigint := 0;
begin
  perform private.require_shop_admin(p_shop_id);
  select * into v_shop from public.shops where id = p_shop_id;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e
             where coalesce(e ->> 'condition', '') not in ('good', 'damaged')) then
    perform private.fail('INVALID_CONDITION');
  end if;

  perform private.lock_stock(p_shop_id, array(select distinct (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e));
  -- Total per product must be available before any line is taken.
  perform private.json_items(p_items);

  v_no := private.next_no(p_shop_id, 'shop_return');
  insert into public.shop_returns (return_no, shop_id, depot_shop_id, note, created_by)
  values (v_no, p_shop_id, v_depot, p_note, auth.uid()) returning id into v_id;

  for v_line in
    select (e ->> 'product_id')::uuid as product_id, e ->> 'condition' as condition, sum((e ->> 'qty')::int)::int as qty
    from jsonb_array_elements(p_items) e group by 1, 2 order by 1, 2
  loop
    if not exists (select 1 from public.products where id = v_line.product_id and owner_shop_id = v_depot) then
      perform private.fail('NOT_FOUND', 'product ' || v_line.product_id);
    end if;
    v_shop_cost := private.take(p_shop_id, v_line.product_id, v_line.qty, 'shop_return_out', 'shop_returns', v_id);
    v_depot_cost := private.avg_cost(v_depot, v_line.product_id);
    perform private.move(v_depot, v_line.product_id, 'returned', v_line.qty, v_depot_cost,
      'shop_return_in', 'shop_returns', v_id);

    -- R2: credit at the price of the latest received invoice for this product.
    select ii.unit_price_paisa, i.billing_mode into v_price, v_mode
    from public.depot_invoice_items ii join public.depot_invoices i on i.id = ii.invoice_id
    where i.shop_id = p_shop_id and ii.product_id = v_line.product_id and coalesce(ii.received_qty, 0) > 0
    order by i.received_at desc limit 1;
    if v_price is null then
      select wholesale_price_paisa into v_price from public.products where id = v_line.product_id;
      v_mode := case when v_shop.type = 'own_business' then 'on_arrival'
                     else coalesce(private.rule_text('partnership_billing_mode', p_shop_id), 'after_sale') end;
    end if;

    insert into public.shop_return_items (return_id, product_id, qty, condition, unit_credit_paisa,
      credit_billing_mode, shop_unit_cost_paisa, depot_unit_cost_paisa, created_by)
    values (v_id, v_line.product_id, v_line.qty, v_line.condition, v_price, v_mode, v_shop_cost, v_depot_cost, auth.uid());
    if v_mode = 'on_arrival' then
      v_credit := v_credit + v_line.qty::bigint * v_price;
    end if;
    v_price := null;
    v_mode := null;
  end loop;

  update public.shop_returns set credit_total_paisa = v_credit where id = v_id;
  perform private.ledger(p_shop_id, 'return', -v_credit, 'shop_returns', v_id, 'Return #' || v_no);
  perform private.audit('create', 'shop_return', v_id, p_shop_id, null,
    jsonb_build_object('return_no', v_no, 'credit_total_paisa', v_credit, 'items', p_items));
  return jsonb_build_object('id', v_id, 'return_no', v_no, 'credit_total_paisa', v_credit);
end $$;

-- p_items: [{item_id, restock_qty, damaged_qty}]; defaults follow the reported condition.
create function public.inspect_return(p_return_id uuid, p_items jsonb default '[]')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_depot uuid := private.depot_id();
  v_r public.shop_returns;
  v_item public.shop_return_items;
  v_restock int;
  v_damaged int;
  v_cost bigint;
begin
  perform private.require_depot_admin();
  select * into v_r from public.shop_returns where id = p_return_id for update;
  if v_r.id is null then
    perform private.fail('NOT_FOUND', 'return');
  end if;
  if v_r.status <> 'pending' then
    perform private.fail('ALREADY_INSPECTED');
  end if;
  perform private.lock_stock(v_depot, array(select distinct product_id from public.shop_return_items where return_id = v_r.id));

  for v_item in select * from public.shop_return_items where return_id = v_r.id order by id loop
    select (e ->> 'restock_qty')::int, (e ->> 'damaged_qty')::int into v_restock, v_damaged
    from jsonb_array_elements(coalesce(p_items, '[]')) e where (e ->> 'item_id')::uuid = v_item.id;
    if v_restock is null and v_damaged is null then
      v_restock := case when v_item.condition = 'good' then v_item.qty else 0 end;
      v_damaged := v_item.qty - v_restock;
    end if;
    v_restock := coalesce(v_restock, v_item.qty - coalesce(v_damaged, 0));
    v_damaged := coalesce(v_damaged, v_item.qty - v_restock);
    if v_restock < 0 or v_damaged < 0 or v_restock + v_damaged <> v_item.qty then
      perform private.fail('INVALID_QTY');
    end if;
    v_cost := private.take(v_depot, v_item.product_id, v_item.qty, 'return_inspect', 'shop_returns', v_r.id, 'returned');
    if v_restock > 0 then
      perform private.move(v_depot, v_item.product_id, 'saleable', v_restock, v_cost, 'return_inspect', 'shop_returns', v_r.id);
    end if;
    if v_damaged > 0 then
      perform private.move(v_depot, v_item.product_id, 'damaged', v_damaged, v_cost, 'return_inspect', 'shop_returns', v_r.id);
    end if;
    update public.shop_return_items set restocked_qty = v_restock, damaged_qty = v_damaged where id = v_item.id;
    v_restock := null;
    v_damaged := null;
  end loop;

  update public.shop_returns set status = 'inspected', inspected_at = now(), inspected_by = auth.uid() where id = v_r.id;
  perform private.audit('inspect', 'shop_return', v_r.id, v_r.shop_id, null, jsonb_build_object('items', p_items));
end $$;

create function public.mark_damaged(p_shop_id uuid, p_product_id uuid, p_qty integer, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_cost bigint;
  v_id uuid := gen_random_uuid();
begin
  select * into v_shop from public.shops where id = p_shop_id;
  v_me := private.assert_can_write(p_shop_id);
  if not (v_me.role = 'depot_admin' or (v_me.role = 'shop_admin' and v_shop.type = 'own_business')) then
    perform private.fail('NOT_PERMITTED');
  end if;
  perform private.product_for_shop(p_product_id, p_shop_id);
  perform private.lock_stock(p_shop_id, array[p_product_id]);
  v_cost := private.take(p_shop_id, p_product_id, p_qty, 'mark_damaged', 'damage_marks', v_id);
  perform private.move(p_shop_id, p_product_id, 'damaged', p_qty, v_cost, 'mark_damaged', 'damage_marks', v_id);
  insert into public.damage_marks (id, shop_id, product_id, qty, unit_cost_paisa, note, created_by)
  values (v_id, p_shop_id, p_product_id, p_qty, v_cost, p_note, auth.uid());
  perform private.audit('mark_damaged', 'stock', p_product_id, p_shop_id, null,
    jsonb_build_object('qty', p_qty, 'unit_cost_paisa', v_cost, 'note', p_note));
  return v_id;
end $$;

-- p_items: [{product_id, qty}] taken from the depot's damaged bucket.
create function public.create_company_return(p_supplier_name text, p_items jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_depot uuid := private.depot_id();
  v_id uuid;
  v_no bigint;
  v_item record;
  v_cost bigint;
  v_total bigint := 0;
begin
  perform private.require_depot_admin();
  perform private.lock_stock(v_depot, array(select product_id from private.json_items(p_items)));
  v_no := private.next_no(v_depot, 'company_return');
  insert into public.company_returns (return_no, depot_shop_id, supplier_name, note, created_by)
  values (v_no, v_depot, nullif(trim(p_supplier_name), ''), p_note, auth.uid()) returning id into v_id;
  for v_item in select * from private.json_items(p_items) order by product_id loop
    if not exists (select 1 from public.products where id = v_item.product_id and owner_shop_id = v_depot) then
      perform private.fail('NOT_FOUND', 'product ' || v_item.product_id);
    end if;
    v_cost := private.take(v_depot, v_item.product_id, v_item.qty, 'company_return', 'company_returns', v_id, 'damaged');
    insert into public.company_return_items (company_return_id, product_id, qty, unit_cost_paisa, created_by)
    values (v_id, v_item.product_id, v_item.qty, v_cost, auth.uid());
    v_total := v_total + v_item.qty::bigint * v_cost;
  end loop;
  update public.company_returns set total_cost_paisa = v_total where id = v_id;
  perform private.audit('create', 'company_return', v_id, v_depot, null,
    jsonb_build_object('return_no', v_no, 'total_cost_paisa', v_total, 'items', p_items));
  return jsonb_build_object('id', v_id, 'return_no', v_no, 'total_cost_paisa', v_total);
end $$;

-- ---------------------------------------------------------------------------
-- Payments and ledger (Phase 4)
-- ---------------------------------------------------------------------------

create function public.record_shop_payment(
  p_shop_id uuid, p_method public.shop_payment_method, p_amount_paisa bigint,
  p_reference text default null, p_received_at timestamptz default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_no bigint;
  v_before bigint;
begin
  perform private.require_depot_admin();
  if not exists (select 1 from public.shops where id = p_shop_id and type <> 'depot') then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  v_before := private.shop_due(p_shop_id);
  v_no := private.next_no(private.depot_id(), 'shop_payment');
  insert into public.shop_payments (payment_no, shop_id, method, amount_paisa, reference, note, received_at, created_by)
  values (v_no, p_shop_id, p_method, p_amount_paisa, nullif(trim(p_reference), ''), p_note, coalesce(p_received_at, now()), auth.uid())
  returning id into v_id;
  perform private.ledger(p_shop_id, 'payment', -p_amount_paisa, 'shop_payments', v_id,
    initcap(p_method::text) || coalesce(' ' || nullif(trim(p_reference), ''), ''), coalesce(p_received_at, now()));
  perform private.audit('create', 'shop_payment', v_id, p_shop_id, jsonb_build_object('due_paisa', v_before),
    jsonb_build_object('due_paisa', v_before - p_amount_paisa, 'method', p_method, 'amount_paisa', p_amount_paisa, 'reference', p_reference));
  return jsonb_build_object('id', v_id, 'payment_no', v_no, 'due_paisa', v_before - p_amount_paisa);
end $$;

-- Opening balances and corrections; signed (+ shop owes more).
create function public.record_ledger_adjustment(p_shop_id uuid, p_amount_paisa bigint, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_before bigint;
begin
  perform private.require_depot_admin();
  if not exists (select 1 from public.shops where id = p_shop_id and type <> 'depot') then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if p_amount_paisa is null or p_amount_paisa = 0 or coalesce(trim(p_note), '') = '' then
    perform private.fail('INVALID_AMOUNT');
  end if;
  v_before := private.shop_due(p_shop_id);
  perform private.ledger(p_shop_id, 'adjustment', p_amount_paisa, null, null, p_note);
  perform private.audit('adjust', 'shop_ledger', null, p_shop_id, jsonb_build_object('due_paisa', v_before),
    jsonb_build_object('due_paisa', v_before + p_amount_paisa, 'note', p_note));
end $$;

-- Ledger with running balance; RLS applies (security invoker).
create function public.shop_ledger(p_shop_id uuid, p_from timestamptz default null, p_to timestamptz default null)
returns table (id uuid, entry_at timestamptz, type public.ledger_type, note text, ref_table text, ref_id uuid,
               amount_paisa bigint, balance_paisa bigint, is_opening boolean, seq bigint)
language sql stable security invoker set search_path = '' as $$
  with opening as (
    select coalesce(sum(e.amount_paisa), 0)::bigint as bal
    from public.shop_ledger_entries e
    where e.shop_id = p_shop_id and p_from is not null and e.entry_at < p_from
  ), rows as (
    select e.*, row_number() over (order by e.entry_at, e.seq) as rn
    from public.shop_ledger_entries e
    where e.shop_id = p_shop_id
      and (p_from is null or e.entry_at >= p_from)
      and (p_to is null or e.entry_at < p_to)
  )
  select x.* from (
    select null::uuid as id, p_from as entry_at, 'adjustment'::public.ledger_type as type, null::text as note,
           null::text as ref_table, null::uuid as ref_id, 0::bigint as amount_paisa,
           (select bal from opening) as balance_paisa, true as is_opening, 0::bigint as seq
    where p_from is not null
    union all
    select r.id, r.entry_at, r.type, r.note, r.ref_table, r.ref_id, r.amount_paisa,
           ((select bal from opening) + sum(r.amount_paisa) over (order by r.rn))::bigint,
           false, r.rn
    from rows r
  ) x
  order by x.seq
$$;

create function public.shop_dues()
returns table (shop_id uuid, shop_name text, shop_type public.shop_type, due_paisa bigint, last_payment_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, s.type,
    coalesce((select sum(e.amount_paisa) from public.shop_ledger_entries e where e.shop_id = s.id), 0)::bigint,
    (select max(p.received_at) from public.shop_payments p where p.shop_id = s.id)
  from public.shops s where s.type <> 'depot'
  order by s.name
$$;
