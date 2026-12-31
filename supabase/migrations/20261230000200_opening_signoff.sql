-- A new shop compares its old records with Faiyaz and signs off once before it sells.
-- Shops that already exist keep needs_opening = false and carry on as they are.

insert into public.business_rules (key, value) values ('opening_signoff_required', 'true')
on conflict (key, shop_id) do nothing;

alter table public.shops
  add column needs_opening boolean not null default false,
  add column opening_signed_at timestamptz,
  add column opening_signed_by uuid;

create table public.opening_checks (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  item text not null check (item in ('products', 'stock', 'customer_due', 'supplier_due', 'depot_due', 'shops_due', 'cash')),
  old_value bigint not null,
  now_value bigint not null,
  reason text,
  checked_at timestamptz not null default now(),
  checked_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, item)
);
-- Read through opening_status().
alter table public.opening_checks enable row level security;

create or replace function public.create_shop(
  p_type public.shop_type, p_name text, p_code text,
  p_address text default null, p_phone text default null, p_expires_at timestamptz default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  if p_type = 'depot' then
    perform private.fail('NOT_PERMITTED', 'only one depot');
  end if;
  begin
    insert into public.shops (type, name, code, address, phone, expires_at, needs_opening, created_by)
    values (p_type, trim(p_name), lower(trim(p_code)), p_address, p_phone,
            case when p_type = 'own_business' then p_expires_at end,
            coalesce(private.rule_text('opening_signoff_required'), 'true') = 'true', auth.uid())
    returning id into v_id;
  exception when unique_violation then
    perform private.fail('DUPLICATE_CODE');
  end;
  perform private.audit('create', 'shop', v_id, v_id, null,
    (select to_jsonb(s) from public.shops s where s.id = v_id));
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------

create function private.require_opened()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.shops s where s.id = new.shop_id and s.needs_opening and s.opening_signed_at is null) then
    perform private.fail('OPENING_REQUIRED');
  end if;
  return new;
end $$;
-- Named to run before stamp_shift: sign-off comes before the first shift.
create trigger opening_required before insert on public.sales
  for each row execute function private.require_opened();
create trigger opening_required before insert on public.customer_payments
  for each row execute function private.require_opened();

-- The share lock waits for a sign-off in progress, so nothing slips in behind it.
create function private.assert_opening_unlocked(p_shop_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_signed timestamptz;
begin
  select opening_signed_at into v_signed from public.shops where id = p_shop_id for share;
  if v_signed is not null then
    perform private.fail('OPENING_LOCKED');
  end if;
end $$;

create function private.opening_stock_unlocked()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_opening_unlocked(new.shop_id);
  return new;
end $$;
create trigger opening_stock_unlocked before insert on public.stock_movements
  for each row when (new.type = 'opening_stock') execute function private.opening_stock_unlocked();

create or replace function public.record_opening_balance(
  p_shop_id uuid, p_amount_paisa bigint, p_as_of date, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_depot_admin();
  if not exists (select 1 from public.shops where id = p_shop_id and type <> 'depot') then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  perform private.assert_opening_unlocked(p_shop_id);
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if p_as_of is null or p_as_of > private.dhaka_date() then
    perform private.fail('INVALID_AMOUNT', 'as_of');
  end if;
  insert into public.shop_ledger_entries (shop_id, type, amount_paisa, note, entry_at, due_date, created_by)
  values (p_shop_id, 'adjustment', p_amount_paisa,
          coalesce(nullif(trim(p_note), ''), 'Opening balance'),
          p_as_of::timestamp at time zone 'Asia/Dhaka', p_as_of, auth.uid())
  returning id into v_id;
  perform private.audit('opening_balance', 'shop_ledger', v_id, p_shop_id, null,
    jsonb_build_object('amount_paisa', p_amount_paisa, 'as_of', p_as_of));
  return jsonb_build_object('id', v_id, 'due_paisa', private.shop_due(p_shop_id));
end $$;

-- What a customer owed on paper before the app. This is the total: saving it again corrects a mistake,
-- 0 removes it. Only while a new shop is getting ready, so a running shop cannot raise a debt this way.
create function public.record_customer_opening_due(p_customer_id uuid, p_amount_paisa bigint, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_c public.customers;
  v_before bigint;
  v_change bigint;
begin
  select * into v_c from public.customers where id = p_customer_id for update;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'customer');
  end if;
  perform private.require_shop_admin(v_c.shop_id);
  perform private.assert_opening_unlocked(v_c.shop_id);
  if not (select needs_opening from public.shops where id = v_c.shop_id) then
    perform private.fail('OPENING_LOCKED');
  end if;
  if p_amount_paisa is null or p_amount_paisa < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  v_before := private.customer_due(v_c.id);
  select p_amount_paisa - coalesce(sum(amount_paisa), 0) into v_change
  from public.customer_ledger_entries where customer_id = v_c.id and ref_table = 'opening';
  if v_change = 0 then
    return jsonb_build_object('due_paisa', v_before);
  end if;
  insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, note, created_by)
  values (v_c.shop_id, v_c.id, 'adjustment', v_change, 'opening', coalesce(nullif(trim(p_note), ''), 'Old due'), auth.uid());
  perform private.audit('opening_balance', 'customer', v_c.id, v_c.shop_id,
    jsonb_build_object('due_paisa', v_before), jsonb_build_object('due_paisa', v_before + v_change));
  return jsonb_build_object('due_paisa', v_before + v_change);
end $$;

-- ---------------------------------------------------------------------------
-- The checklist
-- ---------------------------------------------------------------------------

-- Lines for a shop with Faiyaz's own figure; null where only a count can tell (cash).
create function private.opening_items(p_shop_id uuid)
returns table (item text, ord integer, value bigint)
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.shops where id = p_shop_id)
  select 'products', 1, (select count(*) from public.stock_balances b where b.shop_id = p_shop_id and b.saleable_qty > 0)::bigint
  union all
  select 'stock', 2, coalesce((select sum(b.saleable_qty) from public.stock_balances b where b.shop_id = p_shop_id), 0)::bigint
  union all
  select 'customer_due', 3, coalesce((
      select sum(d.due) from (select sum(e.amount_paisa) as due from public.customer_ledger_entries e
                              where e.shop_id = p_shop_id group by e.customer_id) d where d.due > 0), 0)::bigint
    from s where s.type <> 'depot'
  union all
  select 'supplier_due', 4, coalesce((select sum(e.amount_paisa) from public.supplier_ledger_entries e where e.shop_id = p_shop_id), 0)::bigint
    from s where s.type <> 'partnership'
  union all
  select 'depot_due', 5, private.shop_due(p_shop_id) from s where s.type <> 'depot'
  union all
  select 'shops_due', 6, coalesce((select sum(e.amount_paisa) from public.shop_ledger_entries e), 0)::bigint from s where s.type = 'depot'
  union all
  select 'cash', 7, null
$$;

-- A shop signs for itself, the depot for the depot.
create function private.require_opening_admin(p_shop_id uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
begin
  v_me := private.assert_can_write(p_shop_id);
  if v_me.role = 'staff' or v_me.shop_id <> p_shop_id then
    perform private.fail('NOT_PERMITTED');
  end if;
end $$;

create function public.opening_status(p_shop_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() or private.my_shop_id() is distinct from p_shop_id or not private.can_read_shop(p_shop_id) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return (
    select jsonb_build_object(
      'needs_opening', s.needs_opening, 'signed_at', s.opening_signed_at,
      'signed_by', (select display_name from public.profiles where user_id = s.opening_signed_by),
      'items', (
        select jsonb_agg(jsonb_build_object(
          'item', i.item, 'value', case when s.opening_signed_at is null then i.value else c.now_value end,
          'old_value', c.old_value, 'now_value', c.now_value, 'reason', c.reason) order by i.ord)
        from private.opening_items(p_shop_id) i
        left join public.opening_checks c on c.shop_id = p_shop_id and c.item = i.item))
    from public.shops s where s.id = p_shop_id);
end $$;

create function public.save_opening_check(
  p_shop_id uuid, p_item text, p_old_value bigint, p_counted bigint default null, p_reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_item record;
  v_now bigint;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_before jsonb;
begin
  perform private.require_opening_admin(p_shop_id);
  perform private.assert_opening_unlocked(p_shop_id);
  select * into v_item from private.opening_items(p_shop_id) i where i.item = p_item;
  if v_item.item is null then
    perform private.fail('NOT_FOUND', 'item');
  end if;
  v_now := coalesce(v_item.value, p_counted);
  if p_old_value is null or v_now is null or p_old_value < 0 or (v_item.value is null and v_now < 0) then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if v_now <> p_old_value and v_reason is null then
    perform private.fail('REASON_REQUIRED');
  end if;
  select to_jsonb(c) into v_before from public.opening_checks c where c.shop_id = p_shop_id and c.item = p_item;
  insert into public.opening_checks (shop_id, item, old_value, now_value, reason, checked_by, created_by)
  values (p_shop_id, p_item, p_old_value, v_now, case when v_now <> p_old_value then v_reason end, auth.uid(), auth.uid())
  on conflict (shop_id, item) do update set old_value = excluded.old_value, now_value = excluded.now_value,
    reason = excluded.reason, checked_at = now(), checked_by = excluded.checked_by;
  perform private.audit('check', 'opening', null, p_shop_id, v_before,
    jsonb_build_object('item', p_item, 'old_value', p_old_value, 'now_value', v_now, 'reason', v_reason));
end $$;

create function public.sign_off_opening(p_shop_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_shop public.shops;
begin
  perform private.require_opening_admin(p_shop_id);
  select * into v_shop from public.shops where id = p_shop_id for update;
  if v_shop.opening_signed_at is not null then
    perform private.fail('OPENING_LOCKED');
  end if;
  if not v_shop.needs_opening and v_shop.type <> 'depot' then
    perform private.fail('NOT_PERMITTED', 'already open');
  end if;
  -- Every line checked, and no figure has moved since.
  if exists (
    select 1 from private.opening_items(p_shop_id) i
    left join public.opening_checks c on c.shop_id = p_shop_id and c.item = i.item
    where c.id is null or (i.value is not null and i.value <> c.now_value)
  ) then
    perform private.fail('OPENING_NOT_READY');
  end if;
  update public.shops set opening_signed_at = now(), opening_signed_by = auth.uid() where id = p_shop_id;
  perform private.audit('sign_off', 'opening', null, p_shop_id, null,
    (select jsonb_agg(to_jsonb(c)) from public.opening_checks c where c.shop_id = p_shop_id));
end $$;

-- A wipe (go-live, demo reset) starts the depot's checklist again.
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
  update public.shops set opening_signed_at = null, opening_signed_by = null where id = v_depot;
end $fn$;

revoke execute on function
  private.require_opened(), private.opening_stock_unlocked(), private.assert_opening_unlocked(uuid), private.opening_items(uuid)
  from public, anon, authenticated;
revoke execute on function
  public.record_customer_opening_due(uuid, bigint, text), public.opening_status(uuid),
  public.save_opening_check(uuid, text, bigint, bigint, text), public.sign_off_opening(uuid)
  from public, anon;
grant execute on function
  public.record_customer_opening_due(uuid, bigint, text), public.opening_status(uuid),
  public.save_opening_check(uuid, text, bigint, bigint, text), public.sign_off_opening(uuid)
  to authenticated;
