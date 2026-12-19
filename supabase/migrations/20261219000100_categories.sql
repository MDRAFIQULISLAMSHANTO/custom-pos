-- Product categories.
--   Every product may carry one category. The depot admin keeps the list in Settings.
--   Sell, Products and Stock filter by it, and Reports adds sales up by it.

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  is_active boolean not null default true,
  -- Came with the demo data. Cleared as soon as the depot admin saves the row, so
  -- that a demo reset or go-live removes only the ones nobody has touched.
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);
create unique index categories_name_key on public.categories (lower(trim(name)));
alter table public.categories enable row level security;
-- Category names are not private: the counter needs them to filter its shelf.
create policy categories_select on public.categories for select to authenticated using (true);
grant select on public.categories to authenticated, service_role;

alter table public.products add column category_id uuid references public.categories (id);
create index products_category_idx on public.products (category_id);

create function public.save_category(p_id uuid, p_name text, p_is_active boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old public.categories;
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
    select * into v_old from public.categories where id = p_id for update;
    if v_old.id is null then
      perform private.fail('NOT_FOUND', 'category');
    end if;
  end if;
  begin
    if v_old.id is null then
      insert into public.categories (name, is_active, created_by) values (v_name, coalesce(p_is_active, true), auth.uid())
      returning id into v_id;
    else
      update public.categories set name = v_name, is_active = coalesce(p_is_active, true), is_demo = false, updated_at = now()
      where id = v_old.id returning id into v_id;
    end if;
  exception when unique_violation then
    perform private.fail('DUPLICATE_NAME');
  end;
  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'category', v_id, private.depot_id(),
    case when v_old.id is null then null else to_jsonb(v_old) end,
    (select to_jsonb(c) from public.categories c where c.id = v_id));
  return v_id;
end $$;

-- upsert_product gains p_category_id (a new last parameter, so named calls keep working).
drop function public.upsert_product(uuid, uuid, text, text, text, bigint, bigint, bigint, integer, boolean, uuid);
create function public.upsert_product(
  p_id uuid, p_owner_shop_id uuid, p_name text, p_barcode text, p_unit text,
  p_purchase_price_paisa bigint, p_wholesale_price_paisa bigint, p_retail_price_paisa bigint,
  p_reorder_level integer default null, p_is_active boolean default true, p_company_id uuid default null,
  p_category_id uuid default null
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
  if p_category_id is not null and not exists (select 1 from public.categories where id = p_category_id) then
    perform private.fail('NOT_FOUND', 'category');
  end if;

  -- A shop's own barcode may not shadow a depot product at the counter.
  if v_barcode is not null and v_owner.type <> 'depot' and exists (
       select 1 from public.products where owner_shop_id = private.depot_id() and barcode = v_barcode) then
    perform private.fail('DUPLICATE_BARCODE');
  end if;

  begin
    if v_old.id is null then
      insert into public.products (owner_shop_id, name, barcode, unit, purchase_price_paisa,
        wholesale_price_paisa, retail_price_paisa, reorder_level, is_active, company_id, category_id, created_by)
      values (v_owner.id, trim(p_name), v_barcode, coalesce(nullif(trim(p_unit), ''), 'pcs'),
        p_purchase_price_paisa, p_wholesale_price_paisa, p_retail_price_paisa, p_reorder_level,
        coalesce(p_is_active, true), p_company_id, p_category_id, auth.uid())
      returning id into v_id;
    else
      update public.products set name = trim(p_name), barcode = v_barcode,
        unit = coalesce(nullif(trim(p_unit), ''), 'pcs'),
        purchase_price_paisa = p_purchase_price_paisa, wholesale_price_paisa = p_wholesale_price_paisa,
        retail_price_paisa = p_retail_price_paisa, reorder_level = p_reorder_level,
        is_active = coalesce(p_is_active, true), company_id = p_company_id,
        category_id = p_category_id, updated_at = now()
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

-- What each category sold in a period. Every bill line counts, also one of a product
-- that has been switched off since, so the rows add up to the sales total.
create function public.report_category_sales(p_shop_id uuid, p_from date, p_to date)
returns table (category_id uuid, category_name text, products bigint, sold_qty bigint, sales_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name, count(distinct si.product_id), coalesce(sum(si.qty), 0)::bigint,
         coalesce(sum(si.line_total_paisa), 0)::bigint
    from public.sale_items si
    left join public.products p on p.id = si.product_id
    left join public.categories c on c.id = p.category_id
   where si.business_date between p_from and p_to
     and (p_shop_id is null or si.shop_id = p_shop_id)
   group by c.id, c.name
   order by (c.id is null), 5 desc, 2;
$$;

-- ---------------------------------------------------------------------------
-- Demo data: a starting list, and a category for every demo product
-- ---------------------------------------------------------------------------

create function private.demo_categories()
returns void language plpgsql security definer set search_path = '' as $fn$
begin
  insert into public.categories (name, is_demo, created_at)
  select x.name, true, now() + make_interval(secs => x.n)
    from (values (1, 'Rice, flour & pulses'), (2, 'Oil & ghee'), (3, 'Spices, salt & sugar'), (4, 'Snacks & bakery'),
                 (5, 'Drinks'), (6, 'Dairy & eggs'), (7, 'Personal care'), (8, 'Household & cleaning')) x (n, name)
  on conflict do nothing;

  -- Depot products by barcode, a shop's own ones by name. Only where none is set.
  update public.products p set category_id = c.id
    from (values
      ('Rice, flour & pulses', array['8901000000035','8901000000042','8901000000073','8901000100001','8901000100002','8901000100003',
                                     '8901000100004','8901000100005','8901000100006','8901000100007','8901000100008']),
      ('Oil & ghee', array['8901000000011','8901000000028','8901000100009','8901000100010','8901000100011','8901000100012']),
      ('Spices, salt & sugar', array['8901000000059','8901000000066','8901000100013','8901000100014','8901000100015','8901000100016',
                                     '8901000100017','8901000100018','8901000100033']),
      ('Snacks & bakery', array['8901000100019','8901000100020','8901000100021','8901000100022','8901000100023','8901000100024','Bakery Bread 400g']),
      ('Drinks', array['8901000000080','8901000100025','8901000100026','8901000100027','8901000100028','8901000100029']),
      ('Dairy & eggs', array['8901000000097','8901000100030','8901000100031','8901000100032','Farm Eggs (dozen)']),
      ('Personal care', array['8901000000110','8901000100034','8901000100035','8901000100036','8901000100037','8901000100038',
                              '8901000100039','8901000100040','8901000100041']),
      ('Household & cleaning', array['8901000000103','8901000100042','8901000100043','8901000100044','8901000100045','8901000100046',
                                     '8901000100047','8901000100048','8901000100049','Carry Bags (100)'])
    ) x (category, keys)
    join public.categories c on lower(trim(c.name)) = lower(x.category)
   where p.category_id is null and coalesce(p.barcode, p.name) = any (x.keys);
end $fn$;

create or replace function private.demo_wipe()
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_depot uuid := private.depot_id();
  v_tables text;
begin
  select string_agg(format('public.%I', t.tablename), ', ')
    into v_tables
    from pg_tables t
   where t.schemaname = 'public' and t.tablename not in ('shops', 'profiles', 'business_rules', 'companies', 'categories');
  execute 'truncate ' || v_tables || ', private.doc_counters, private.stock_locks restart identity cascade';
  -- Categories the depot added or edited stay; the untouched demo ones go.
  delete from public.categories where is_demo;
  delete from public.business_rules where shop_id is not null;
  -- Profiles go with their login (on delete cascade). Depot admins stay.
  delete from auth.users u
   where u.id in (select p.user_id from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot);
  delete from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot;
  delete from public.shops s where s.id <> v_depot;
end $fn$;

create or replace function private.demo_seed()
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_sonapur uuid := '10000000-0000-4000-b000-000000000001';
  v_admin uuid := '00000000-0000-4000-a000-000000000011';
  v_customer uuid;
begin
  perform private.demo_seed_base();
  perform private.demo_categories();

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

-- The demo world that is already loaded gets its categories without a reset.
do $$
begin
  if exists (select 1 from public.business_rules where key = 'demo_mode' and shop_id is null and value = 'true'::jsonb) then
    perform private.demo_categories();
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Grants: RPCs for signed-in users only; helpers for nobody
-- ---------------------------------------------------------------------------

revoke execute on function private.demo_categories() from public, anon, authenticated;
revoke execute on function public.save_category(uuid, text, boolean) from public, anon;
revoke execute on function public.upsert_product(uuid, uuid, text, text, text, bigint, bigint, bigint, integer, boolean, uuid, uuid) from public, anon;
revoke execute on function public.report_category_sales(uuid, date, date) from public, anon;
grant execute on function public.save_category(uuid, text, boolean),
  public.upsert_product(uuid, uuid, text, text, text, bigint, bigint, bigint, integer, boolean, uuid, uuid),
  public.report_category_sales(uuid, date, date)
  to authenticated, service_role;

notify pgrst, 'reload schema';
