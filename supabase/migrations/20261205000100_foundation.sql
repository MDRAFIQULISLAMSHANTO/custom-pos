-- Phase 1: shops, users, roles, rules, audit, RLS helpers.
-- Conventions:
--   * money is bigint paisa, quantities are integer pieces
--   * every write goes through a SECURITY DEFINER RPC; tables have no write policies
--   * errors are raised as stable codes ('NOT_PERMITTED', 'SHOP_EXPIRED', ...)

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- New functions are not callable by anon / public unless granted.
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema private revoke execute on functions from public;
alter default privileges in schema private grant execute on functions to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

create type public.shop_type as enum ('depot', 'own_business', 'partnership');
create type public.user_role as enum ('depot_admin', 'shop_admin', 'staff');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  type public.shop_type not null,
  name text not null check (length(trim(name)) > 0),
  code text not null unique check (code ~ '^[a-z0-9]{2,20}$'),
  address text,
  phone text,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);
create unique index shops_one_depot on public.shops ((true)) where type = 'depot';

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  shop_id uuid not null references public.shops (id),
  role public.user_role not null,
  display_name text not null check (length(trim(display_name)) > 0),
  username text not null check (username ~ '^[a-z0-9._-]{2,30}$'),
  is_active boolean not null default true,
  approval_pin_hash text,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, username)
);
create index profiles_shop_idx on public.profiles (shop_id);

create table public.staff_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  shop_id uuid not null references public.shops (id),
  login_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  logout_at timestamptz,
  logout_reason text check (logout_reason in ('logout', 'revoked', 'timeout', 'replaced')),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index staff_sessions_shop_idx on public.staff_sessions (shop_id, login_at);
create index staff_sessions_open_idx on public.staff_sessions (user_id) where logout_at is null;

create table public.business_rules (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  shop_id uuid references public.shops (id),
  value jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique nulls not distinct (key, shop_id)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor uuid,
  shop_id uuid references public.shops (id),
  action text not null,
  entity text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index audit_log_shop_idx on public.audit_log (shop_id, created_at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);

-- Failed / successful logins, for PIN lockout. Service role only.
create table public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  login text not null,
  succeeded boolean not null,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index login_attempts_login_idx on public.login_attempts (login, created_at desc);

-- Sequential document numbers per shop (bill_no, invoice_no...). Internal.
create table private.doc_counters (
  shop_id uuid not null references public.shops (id),
  doc_type text not null,
  last_no bigint not null default 0,
  primary key (shop_id, doc_type)
);

-- Business rules (BUILD_PLAN.md §2). Global defaults; per-shop rows override.
insert into public.business_rules (key, value) values
  ('partnership_profit_share_pct', 'null'),
  ('partnership_billing_mode', '"after_sale"'),
  ('subscription_plans', '{"monthly": {"enabled": true, "price_paisa": null}, "yearly": {"enabled": true, "price_paisa": null}}'),
  ('expiry_grace_days', '3'),
  ('own_business_prices_own_products', 'true'),
  ('default_reorder_level', '100'),
  ('due_permanent_only', 'true'),
  ('incentive_mode', '"free_item"'),
  ('customer_returns_enabled', 'true'),
  ('staff_discount_enabled', 'false'),
  ('offline_mode', 'false'),
  ('depot_visibility_own_business', '"depot_products_only"'),
  ('idle_lock_minutes', '10'),
  ('session_timeout_minutes', '30');

-- ---------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------

create function private.fail(p_code text, p_detail text default null)
returns void language plpgsql as $$
begin
  if p_detail is null then
    raise exception using message = p_code, errcode = 'P0001';
  else
    raise exception using message = p_code || ': ' || p_detail, errcode = 'P0001';
  end if;
end $$;

create function private.my_profile()
returns public.profiles
language sql stable security definer set search_path = '' as $$
  select p.* from public.profiles p where p.user_id = auth.uid() and p.is_active
$$;

create function private.my_shop_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.shop_id from public.profiles p where p.user_id = auth.uid() and p.is_active
$$;

create function private.my_role()
returns public.user_role language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.user_id = auth.uid() and p.is_active
$$;

create function private.is_depot_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'depot_admin' from public.profiles p
                   where p.user_id = auth.uid() and p.is_active), false)
$$;

create function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role in ('depot_admin', 'shop_admin') from public.profiles p
                   where p.user_id = auth.uid() and p.is_active), false)
$$;

create function private.depot_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.shops s where s.type = 'depot'
$$;

create function private.rule(p_key text, p_shop_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select r.value from public.business_rules r where r.key = p_key and r.shop_id = p_shop_id),
    (select r.value from public.business_rules r where r.key = p_key and r.shop_id is null)
  )
$$;

create function private.rule_text(p_key text, p_shop_id uuid default null)
returns text language sql stable as $$
  select private.rule(p_key, p_shop_id) #>> '{}'
$$;

-- 'active' | 'grace' (read-only) | 'locked'
create function private.shop_status(p_shop_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when s.id is null then 'locked'
    when not s.is_active then 'locked'
    when s.type <> 'own_business' or s.expires_at is null or now() < s.expires_at then 'active'
    when now() < s.expires_at + make_interval(days => coalesce((private.rule('expiry_grace_days', s.id) #>> '{}')::int, 0)) then 'grace'
    else 'locked'
  end
  from (select p_shop_id as sid) x
  left join public.shops s on s.id = x.sid
$$;

-- Depot admins read every shop; others read their own shop unless it is locked.
create function private.can_read_shop(p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.role = 'depot_admin' then true
      when p.shop_id = p_shop_id then private.shop_status(p_shop_id) <> 'locked'
      else false
    end
    from public.profiles p where p.user_id = auth.uid() and p.is_active
  ), false)
$$;

-- D11: what the depot sees of own-business shops.
create function private.depot_full_view(p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.type <> 'own_business'
        or private.rule_text('depot_visibility_own_business', s.id) = 'everything'
    from public.shops s where s.id = p_shop_id
  ), false)
$$;

-- Shop-scoped rows that hold own-business private data (sales, customers, expenses...).
create function private.can_read_shop_private(p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_read_shop(p_shop_id)
     and (not private.is_depot_admin() or private.depot_full_view(p_shop_id))
$$;

-- Same, but hidden from staff (accounts, ledgers, invoices).
create function private.can_read_shop_admin(p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_read_shop(p_shop_id) and private.is_admin()
$$;

-- Every write RPC starts here (BUILD_PLAN.md §3.4).
create function private.assert_can_write(p_shop_id uuid)
returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_status text;
begin
  select * into v_me from public.profiles where user_id = auth.uid();
  if v_me.user_id is null or not v_me.is_active then
    perform private.fail('NOT_PERMITTED', 'inactive user');
  end if;
  select * into v_shop from public.shops where id = p_shop_id;
  if v_shop.id is null then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if v_me.role <> 'depot_admin' and v_me.shop_id <> p_shop_id then
    perform private.fail('NOT_PERMITTED', 'other shop');
  end if;
  if not v_shop.is_active then
    perform private.fail('SHOP_INACTIVE');
  end if;
  v_status := private.shop_status(p_shop_id);
  if v_status <> 'active' then
    perform private.fail('SHOP_EXPIRED', coalesce(v_shop.expires_at::text, ''));
  end if;
  return v_me;
end $$;

create function private.audit(
  p_action text, p_entity text, p_entity_id uuid, p_shop_id uuid,
  p_before jsonb default null, p_after jsonb default null
) returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, shop_id, action, entity, entity_id, before, after, created_by)
  values (auth.uid(), p_shop_id, p_action, p_entity, p_entity_id, p_before, p_after, auth.uid())
$$;

create function private.next_no(p_shop_id uuid, p_doc_type text)
returns bigint language sql security definer set search_path = '' as $$
  insert into private.doc_counters as c (shop_id, doc_type, last_no)
  values (p_shop_id, p_doc_type, 1)
  on conflict (shop_id, doc_type) do update set last_no = c.last_no + 1
  returning last_no
$$;

create function private.dhaka_date(p_at timestamptz default now())
returns date language sql immutable as $$
  select (p_at at time zone 'Asia/Dhaka')::date
$$;

create function private.dhaka_start(p_date date)
returns timestamptz language sql immutable as $$
  select (p_date::timestamp at time zone 'Asia/Dhaka')
$$;

create function private.can_manage_user(p_actor uuid, p_shop_id uuid, p_role public.user_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when a.role = 'depot_admin' then
        (p_role = 'depot_admin' and s.type = 'depot')
        or (p_role in ('shop_admin', 'staff') and s.type <> 'depot')
      when a.role = 'shop_admin' then
        a.shop_id = p_shop_id and p_role in ('shop_admin', 'staff')
      else false
    end
    from public.profiles a, public.shops s
    where a.user_id = p_actor and a.is_active and s.id = p_shop_id
  ), false)
$$;

-- Shop type never changes after creation.
create function private.shops_type_immutable()
returns trigger language plpgsql as $$
begin
  if new.type <> old.type then
    perform private.fail('NOT_PERMITTED', 'shop type cannot change');
  end if;
  return new;
end $$;
create trigger shops_type_immutable before update on public.shops
  for each row execute function private.shops_type_immutable();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.shops enable row level security;
alter table public.profiles enable row level security;
alter table public.staff_sessions enable row level security;
alter table public.business_rules enable row level security;
alter table public.audit_log enable row level security;
alter table public.login_attempts enable row level security;
alter table private.doc_counters enable row level security;

create policy shops_select on public.shops for select to authenticated
  using (private.can_read_shop(id));

create policy profiles_select on public.profiles for select to authenticated
  using (
    user_id = auth.uid()
    or (private.is_admin() and private.can_read_shop(shop_id))
  );

create policy staff_sessions_select on public.staff_sessions for select to authenticated
  using (user_id = auth.uid() or (private.is_admin() and private.can_read_shop_private(shop_id)));

create policy business_rules_select on public.business_rules for select to authenticated
  using (shop_id is null or private.can_read_shop(shop_id));

create policy audit_log_select on public.audit_log for select to authenticated
  using (private.is_admin() and shop_id is not null and private.can_read_shop_private(shop_id));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Everything the app shell needs; works even when the shop is locked.
create function public.get_my_context()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_depot public.shops;
begin
  select * into v_me from public.profiles where user_id = auth.uid();
  if v_me.user_id is null or not v_me.is_active then
    perform private.fail('NOT_PERMITTED', 'inactive user');
  end if;
  select * into v_shop from public.shops where id = v_me.shop_id;
  select * into v_depot from public.shops where type = 'depot';
  return jsonb_build_object(
    'user_id', v_me.user_id,
    'role', v_me.role,
    'display_name', v_me.display_name,
    'username', v_me.username,
    'has_approval_pin', v_me.approval_pin_hash is not null,
    'shop', jsonb_build_object(
      'id', v_shop.id, 'type', v_shop.type, 'name', v_shop.name, 'code', v_shop.code,
      'expires_at', v_shop.expires_at, 'is_active', v_shop.is_active,
      'status', private.shop_status(v_shop.id),
      'grace_days', (private.rule('expiry_grace_days', v_shop.id) #>> '{}')::int
    ),
    'depot', jsonb_build_object('id', v_depot.id, 'name', v_depot.name, 'phone', v_depot.phone, 'address', v_depot.address),
    'idle_lock_minutes', (private.rule('idle_lock_minutes', v_shop.id) #>> '{}')::int
  );
end $$;

create function public.create_shop(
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
    insert into public.shops (type, name, code, address, phone, expires_at, created_by)
    values (p_type, trim(p_name), lower(trim(p_code)), p_address, p_phone,
            case when p_type = 'own_business' then p_expires_at end, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    perform private.fail('DUPLICATE_CODE');
  end;
  perform private.audit('create', 'shop', v_id, v_id, null,
    (select to_jsonb(s) from public.shops s where s.id = v_id));
  return v_id;
end $$;

create function public.update_shop(
  p_shop_id uuid, p_name text, p_address text, p_phone text, p_is_active boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  select to_jsonb(s) into v_before from public.shops s where s.id = p_shop_id;
  if v_before is null then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  update public.shops set name = trim(p_name), address = p_address, phone = p_phone,
    is_active = case when type = 'depot' then true else p_is_active end
  where id = p_shop_id;
  perform private.audit('update', 'shop', p_shop_id, p_shop_id, v_before,
    (select to_jsonb(s) from public.shops s where s.id = p_shop_id));
end $$;

-- Called by the app before it creates an auth user with the service role.
create function public.assert_can_manage_user(p_shop_id uuid, p_role public.user_role)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_manage_user(auth.uid(), p_shop_id, p_role) then
    perform private.fail('NOT_PERMITTED');
  end if;
end $$;

-- Service role only: attach a profile to a freshly created auth user.
create function public.svc_create_profile(
  p_user_id uuid, p_shop_id uuid, p_role public.user_role,
  p_username text, p_display_name text, p_actor uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage_user(p_actor, p_shop_id, p_role) then
    perform private.fail('NOT_PERMITTED');
  end if;
  begin
    insert into public.profiles (user_id, shop_id, role, username, display_name, created_by)
    values (p_user_id, p_shop_id, p_role, lower(trim(p_username)), trim(p_display_name), p_actor);
  exception when unique_violation then
    perform private.fail('DUPLICATE_USERNAME');
  end;
  insert into public.audit_log (actor, shop_id, action, entity, entity_id, after, created_by)
  values (p_actor, p_shop_id, 'create', 'profile', p_user_id,
    jsonb_build_object('role', p_role, 'username', p_username, 'display_name', p_display_name), p_actor);
end $$;
revoke execute on function public.svc_create_profile from authenticated;

-- Service role only: record a login attempt and report lockout.
create function public.svc_login_locked(p_login text)
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) >= 5 from public.login_attempts
  where login = lower(p_login) and not succeeded and created_at > now() - interval '15 minutes'
    and created_at > coalesce((select max(created_at) from public.login_attempts
                               where login = lower(p_login) and succeeded), '-infinity')
$$;
revoke execute on function public.svc_login_locked from authenticated;

create function public.svc_record_login(p_login text, p_succeeded boolean)
returns void language sql security definer set search_path = '' as $$
  insert into public.login_attempts (login, succeeded) values (lower(p_login), p_succeeded)
$$;
revoke execute on function public.svc_record_login from authenticated;

create function public.set_user_active(p_user_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_target public.profiles;
begin
  select * into v_target from public.profiles where user_id = p_user_id;
  if v_target.user_id is null then
    perform private.fail('NOT_FOUND', 'user');
  end if;
  if p_user_id = auth.uid() or not private.can_manage_user(auth.uid(), v_target.shop_id, v_target.role) then
    perform private.fail('NOT_PERMITTED');
  end if;
  update public.profiles set is_active = p_active where user_id = p_user_id;
  if not p_active then
    update public.staff_sessions set logout_at = now(), logout_reason = 'revoked'
    where user_id = p_user_id and logout_at is null;
    -- Kill refresh tokens so the user is signed out everywhere. Access is already
    -- refused by is_active checks (and the app bans the auth user), so this is best effort.
    begin
      delete from auth.sessions where user_id = p_user_id;
    exception when insufficient_privilege then
      null;
    end;
  end if;
  perform private.audit(case when p_active then 'reactivate' else 'revoke' end, 'profile',
    p_user_id, v_target.shop_id, jsonb_build_object('is_active', v_target.is_active),
    jsonb_build_object('is_active', p_active));
end $$;

-- Admins set their own 6-digit approval PIN (wholesale switch, R5).
create function public.set_approval_pin(p_pin text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := private.my_profile();
begin
  if v_me.user_id is null or v_me.role = 'staff' then
    perform private.fail('NOT_PERMITTED');
  end if;
  if p_pin !~ '^\d{6}$' then
    perform private.fail('INVALID_PIN');
  end if;
  update public.profiles set approval_pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf'))
  where user_id = v_me.user_id;
  perform private.audit('set_approval_pin', 'profile', v_me.user_id, v_me.shop_id);
end $$;

create function public.start_session()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := private.my_profile();
  v_id uuid;
begin
  if v_me.user_id is null then
    perform private.fail('NOT_PERMITTED', 'inactive user');
  end if;
  -- Close sessions that were never logged out at their last sign of life.
  update public.staff_sessions set logout_at = last_seen_at, logout_reason = 'replaced'
  where user_id = v_me.user_id and logout_at is null;
  insert into public.staff_sessions (user_id, shop_id, created_by)
  values (v_me.user_id, v_me.shop_id, v_me.user_id) returning id into v_id;
  return v_id;
end $$;

create function public.heartbeat(p_session_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := private.my_profile();
  v_timeout int;
begin
  if v_me.user_id is null then
    perform private.fail('NOT_PERMITTED', 'inactive user');
  end if;
  v_timeout := coalesce((private.rule('session_timeout_minutes', v_me.shop_id) #>> '{}')::int, 30);
  -- A session silent longer than the timeout is closed at its last sign of life.
  update public.staff_sessions set logout_at = last_seen_at, logout_reason = 'timeout'
  where id = p_session_id and user_id = v_me.user_id and logout_at is null
    and last_seen_at < now() - make_interval(mins => v_timeout);
  update public.staff_sessions set last_seen_at = now()
  where id = p_session_id and user_id = v_me.user_id and logout_at is null;
  if not found then
    perform private.fail('SESSION_CLOSED');
  end if;
end $$;

create function public.end_session(p_session_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.staff_sessions set logout_at = now(), last_seen_at = now(), logout_reason = 'logout'
  where id = p_session_id and user_id = auth.uid() and logout_at is null
$$;

create function public.set_business_rule(p_key text, p_shop_id uuid, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  if not exists (select 1 from public.business_rules where key = p_key and shop_id is null) then
    perform private.fail('NOT_FOUND', 'rule');
  end if;
  select value into v_before from public.business_rules where key = p_key and shop_id is not distinct from p_shop_id;
  if p_value is null and p_shop_id is null then
    -- A global rule is never removed; clearing it stores JSON null (e.g. D1 'not set').
    update public.business_rules set value = 'null'::jsonb, updated_at = now(), updated_by = auth.uid()
    where key = p_key and shop_id is null;
  elsif p_value is null then
    delete from public.business_rules where key = p_key and shop_id = p_shop_id;
  else
    insert into public.business_rules (key, shop_id, value, created_by, updated_by)
    values (p_key, p_shop_id, p_value, auth.uid(), auth.uid())
    on conflict (key, shop_id) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end if;
  perform private.audit('set_rule', 'business_rule', null, p_shop_id,
    jsonb_build_object('key', p_key, 'value', v_before), jsonb_build_object('key', p_key, 'value', p_value));
end $$;
