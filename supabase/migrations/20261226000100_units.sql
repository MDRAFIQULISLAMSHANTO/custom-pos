-- Units of measure.
--   A master list, like an ERP's units of measure. The depot admin keeps it in
--   Settings; the product form picks a product's unit from it instead of free text.
--   products.unit keeps the unit's name (so lists, exports and receipts read as before)
--   and points at the list: renaming a unit renames it on every product.

create table public.units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);
create unique index units_name_lower_key on public.units (lower(trim(name)));
alter table public.units enable row level security;
-- Unit names are not private: every shop picks from the same list.
create policy units_select on public.units for select to authenticated using (true);
grant select on public.units to authenticated, service_role;

insert into public.units (name) values
  ('pcs'), ('kg'), ('g'), ('litre'), ('ml'), ('pack'), ('box'), ('dozen'), ('carton'), ('bottle'), ('bag');

-- Existing products: spell their unit the way the list does, and add any unit the
-- list does not have yet, so every product points at a unit.
update public.products p set unit = u.name
  from public.units u
 where lower(trim(p.unit)) = lower(u.name) and p.unit <> u.name;
insert into public.units (name)
select distinct on (lower(trim(p.unit))) trim(p.unit) from public.products p
 where trim(p.unit) <> '' and not exists (select 1 from public.units u where lower(u.name) = lower(trim(p.unit)))
 order by lower(trim(p.unit)), trim(p.unit);
update public.products p set unit = u.name
  from public.units u
 where lower(trim(p.unit)) = lower(u.name) and p.unit <> u.name;
update public.products set unit = 'pcs' where trim(unit) = '';

alter table public.products
  add constraint products_unit_fkey foreign key (unit) references public.units (name) on update cascade;
create index products_unit_idx on public.products (unit);

-- A product's unit must be on the list. Matching ignores case and spaces and saves
-- the list's spelling. A unit that is no longer in use cannot go on a product, but a
-- product that already has it keeps it. upsert_product and the import need no change.
create function private.product_unit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_unit public.units;
begin
  select * into v_unit from public.units where lower(name) = lower(trim(coalesce(new.unit, '')));
  if v_unit.id is null then
    perform private.fail('UNKNOWN_UNIT', 'unit=' || trim(coalesce(new.unit, '')));
  end if;
  new.unit := v_unit.name;
  if tg_op = 'UPDATE' and new.unit = old.unit then
    return new;
  end if;
  -- A rename reaches here through the foreign key after the old name is gone: let it.
  if not v_unit.is_active
     and (tg_op = 'INSERT' or exists (select 1 from public.units where name = old.unit)) then
    perform private.fail('UNIT_INACTIVE', 'unit=' || v_unit.name);
  end if;
  return new;
end $$;
create trigger products_unit before insert or update of unit on public.products
  for each row execute function private.product_unit();

create function public.save_unit(p_id uuid, p_name text, p_is_active boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old public.units;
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
    select * into v_old from public.units where id = p_id for update;
    if v_old.id is null then
      perform private.fail('NOT_FOUND', 'unit');
    end if;
  end if;
  begin
    if v_old.id is null then
      insert into public.units (name, is_active, created_by) values (v_name, coalesce(p_is_active, true), auth.uid())
      returning id into v_id;
    else
      update public.units set name = v_name, is_active = coalesce(p_is_active, true), updated_at = now()
      where id = v_old.id returning id into v_id;
    end if;
  exception when unique_violation then
    perform private.fail('DUPLICATE_NAME');
  end;
  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'unit', v_id, private.depot_id(),
    case when v_old.id is null then null else to_jsonb(v_old) end,
    (select to_jsonb(u) from public.units u where u.id = v_id));
  return v_id;
end $$;

-- The import checks units in its dry run, row by row, the way it checks categories.
-- A blank unit keeps the product's own (a new product gets pcs).
create or replace function public.import_products(p_owner_shop_id uuid, p_rows jsonb, p_dry_run boolean default true)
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
  v_category text;
  v_company text;
  v_unit text;
  v_unit_row public.units;
begin
  select * into v_owner from public.shops where id = p_owner_shop_id;
  v_me := private.assert_can_write(p_owner_shop_id);
  if not ((v_owner.type = 'depot' and v_me.role = 'depot_admin') or (v_owner.type = 'own_business' and v_me.role = 'shop_admin')) then
    perform private.fail('NOT_PERMITTED');
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_msg := null;
    v_category := nullif(lower(trim(v_row ->> 'category')), '');
    v_company := nullif(lower(trim(v_row ->> 'company')), '');
    v_unit := nullif(lower(trim(v_row ->> 'unit')), '');
    v_existing := private.import_match(p_owner_shop_id, v_row);
    v_unit_row := null;
    if v_unit is not null then
      select * into v_unit_row from public.units where lower(name) = v_unit;
    end if;
    if coalesce(trim(v_row ->> 'name'), '') = '' then
      v_msg := 'MISSING_NAME';
    elsif coalesce(v_row ->> 'purchase_price_paisa', '') !~ '^\d+$'
       or coalesce(v_row ->> 'wholesale_price_paisa', '') !~ '^\d+$'
       or coalesce(v_row ->> 'retail_price_paisa', '') !~ '^\d+$' then
      v_msg := 'INVALID_AMOUNT';
    elsif coalesce(v_row ->> 'opening_qty', '0') !~ '^\d+$' then
      v_msg := 'INVALID_QTY';
    elsif coalesce(v_row ->> 'reorder_level', '') !~ '^\d*$' then
      v_msg := 'INVALID_QTY';
    elsif v_row ->> 'barcode' ~* '^\s*\d+([.,]\d+)?e\+?\d+\s*$' then
      v_msg := 'ROUNDED_BARCODE';
    elsif nullif(trim(v_row ->> 'barcode'), '') is not null
      and (select count(*) from jsonb_array_elements(p_rows) r where trim(r ->> 'barcode') = trim(v_row ->> 'barcode')) > 1 then
      v_msg := 'DUPLICATE_BARCODE';
    elsif v_category is not null and not exists (select 1 from public.categories where lower(name) = v_category) then
      v_msg := 'UNKNOWN_CATEGORY';
    elsif v_company is not null and not exists (select 1 from public.companies where lower(name) = v_company) then
      v_msg := 'UNKNOWN_COMPANY';
    elsif v_unit is not null and v_unit_row.id is null then
      v_msg := 'UNKNOWN_UNIT';
    elsif v_unit is not null and not v_unit_row.is_active and v_existing.unit is distinct from v_unit_row.name then
      v_msg := 'UNIT_INACTIVE';
    end if;

    if v_msg is not null then
      v_errors := v_errors + 1;
    end if;
    v_results := v_results || jsonb_build_object('row', v_i, 'error', v_msg, 'name', trim(v_row ->> 'name'),
      'action', case when v_existing.id is null then 'create' else 'update' end);
  end loop;

  if p_dry_run or v_errors > 0 then
    return jsonb_build_object('ok', v_errors = 0, 'applied', false, 'rows', v_results);
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_existing := private.import_match(p_owner_shop_id, v_row);
    v_category := nullif(lower(trim(v_row ->> 'category')), '');
    v_company := nullif(lower(trim(v_row ->> 'company')), '');
    v_id := public.upsert_product(v_existing.id, p_owner_shop_id, v_row ->> 'name', v_row ->> 'barcode',
      coalesce(nullif(trim(v_row ->> 'unit'), ''), v_existing.unit),
      (v_row ->> 'purchase_price_paisa')::bigint, (v_row ->> 'wholesale_price_paisa')::bigint,
      (v_row ->> 'retail_price_paisa')::bigint, nullif(v_row ->> 'reorder_level', '')::int,
      coalesce(v_existing.is_active, true),
      case when v_company is null then v_existing.company_id
           else (select id from public.companies where lower(name) = v_company limit 1) end,
      case when v_category is null then v_existing.category_id
           else (select id from public.categories where lower(name) = v_category limit 1) end);
    if coalesce((v_row ->> 'opening_qty')::int, 0) > 0 then
      perform private.move(p_owner_shop_id, v_id, 'saleable', (v_row ->> 'opening_qty')::int,
        (v_row ->> 'purchase_price_paisa')::bigint, 'opening_stock', 'import', null);
    end if;
  end loop;
  perform private.audit('import', 'product', null, p_owner_shop_id, null,
    jsonb_build_object('rows', jsonb_array_length(p_rows)));
  return jsonb_build_object('ok', true, 'applied', true, 'rows', v_results);
end $$;

-- Go-live and a demo reset keep the units list, as they keep companies and categories.
create or replace function private.demo_wipe() returns void language plpgsql security definer set search_path = '' as $fn$
declare v_depot uuid := private.depot_id(); v_tables text;
begin
  select string_agg(format('public.%I', t.tablename), ', ') into v_tables from pg_tables t
   where t.schemaname = 'public' and t.tablename not in ('shops', 'profiles', 'business_rules', 'companies', 'categories', 'units');
  execute 'truncate ' || v_tables || ', private.doc_counters, private.stock_locks restart identity cascade';
  delete from public.categories where is_demo;
  delete from public.business_rules where shop_id is not null;
  delete from auth.users u where u.id in (select p.user_id from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot);
  delete from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot;
  delete from public.shops s where s.id <> v_depot;
end $fn$;

revoke execute on function private.product_unit() from public, anon, authenticated;
revoke execute on function public.save_unit(uuid, text, boolean) from public, anon;
grant execute on function public.save_unit(uuid, text, boolean) to authenticated;
