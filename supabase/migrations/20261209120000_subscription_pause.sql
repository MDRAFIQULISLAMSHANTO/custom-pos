-- Subscription pause.
--
-- Pausing was a bare `is_active` switch in the edit-shop dialog. It locked the
-- shop out instantly, with no confirmation, and `shop_status` reported the
-- result as 'locked' — so a shop the depot had deliberately paused showed its
-- staff "your subscription expired on <date>", which was simply untrue. The
-- paid days also kept burning while the shop was shut.
--
-- A pause is now its own state, with its own history, and the days it lasts
-- are credited back to the expiry on resume. `is_active` keeps its old meaning:
-- a shop closed for good.

alter table public.shops add column paused_at timestamptz;

create table public.subscription_pauses (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  paused_at timestamptz not null,
  resumed_at timestamptz,
  days_credited int,
  previous_expires_at timestamptz,
  new_expires_at timestamptz,
  reason text,
  paused_by uuid not null,
  resumed_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index subscription_pauses_shop_idx on public.subscription_pauses (shop_id, paused_at desc);
-- A shop can only be in one pause at a time; the open row is the current one.
create unique index subscription_pauses_open_idx on public.subscription_pauses (shop_id) where resumed_at is null;

alter table public.subscription_pauses enable row level security;
create policy subscription_pauses_select on public.subscription_pauses for select to authenticated
  using (private.can_read_shop_admin(shop_id));

-- 'paused' sits above the expiry checks: why a shop is shut matters more than
-- when it would have expired, and the shop must not be told the wrong reason.
create or replace function private.shop_status(p_shop_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when s.id is null then 'locked'
    when not s.is_active then 'locked'
    when s.paused_at is not null then 'paused'
    when s.type <> 'own_business' or s.expires_at is null or now() < s.expires_at then 'active'
    when now() < s.expires_at + make_interval(days => coalesce((private.rule('expiry_grace_days', s.id) #>> '{}')::int, 0)) then 'grace'
    else 'locked'
  end
  from (select p_shop_id as sid) x
  left join public.shops s on s.id = x.sid
$$;

-- A paused shop is shut out exactly as a locked one is. Only the words differ.
create or replace function private.can_read_shop(p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.role = 'depot_admin' then true
      when p.shop_id = p_shop_id then private.shop_status(p_shop_id) not in ('locked', 'paused')
      else false
    end
    from public.profiles p where p.user_id = auth.uid() and p.is_active
  ), false)
$$;

create function public.pause_subscription(p_shop_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_shop public.shops;
  v_id uuid;
  v_now timestamptz := now();
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  select * into v_shop from public.shops where id = p_shop_id for update;
  if v_shop.id is null or v_shop.type <> 'own_business' then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if v_shop.paused_at is not null then
    perform private.fail('ALREADY_PAUSED');
  end if;
  insert into public.subscription_pauses (shop_id, paused_at, previous_expires_at, reason, paused_by, created_by)
  values (p_shop_id, v_now, v_shop.expires_at, nullif(btrim(coalesce(p_reason, '')), ''), auth.uid(), auth.uid())
  returning id into v_id;
  update public.shops set paused_at = v_now where id = p_shop_id;
  perform private.audit('pause', 'shop', p_shop_id, p_shop_id,
    jsonb_build_object('paused_at', null),
    jsonb_build_object('paused_at', v_now, 'reason', p_reason));
  return jsonb_build_object('id', v_id, 'paused_at', v_now);
end $$;

-- Whole Dhaka days, so the expiry keeps landing on a Dhaka midnight: a pause
-- begun on Monday and lifted on Wednesday returns two days, and one lifted the
-- same day returns none.
create function public.resume_subscription(p_shop_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_shop public.shops;
  v_days int;
  v_new timestamptz;
  v_now timestamptz := now();
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  select * into v_shop from public.shops where id = p_shop_id for update;
  if v_shop.id is null or v_shop.type <> 'own_business' then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if v_shop.paused_at is null then
    perform private.fail('NOT_PAUSED');
  end if;
  v_days := greatest(0, private.dhaka_date(v_now) - private.dhaka_date(v_shop.paused_at));
  v_new := case when v_shop.expires_at is null then null
                else v_shop.expires_at + make_interval(days => v_days) end;
  update public.shops set paused_at = null, expires_at = coalesce(v_new, expires_at) where id = p_shop_id;
  update public.subscription_pauses
     set resumed_at = v_now, resumed_by = auth.uid(), days_credited = v_days,
         new_expires_at = v_new
   where shop_id = p_shop_id and resumed_at is null;
  perform private.audit('resume', 'shop', p_shop_id, p_shop_id,
    jsonb_build_object('paused_at', v_shop.paused_at, 'expires_at', v_shop.expires_at),
    jsonb_build_object('paused_at', null, 'expires_at', v_new, 'days_credited', v_days));
  return jsonb_build_object('days_credited', v_days, 'expires_at', v_new);
end $$;

-- The depot's own screens need the open pause and its history.
create function public.shop_pauses(p_shop_id uuid)
returns table (
  id uuid, paused_at timestamptz, resumed_at timestamptz, days_credited int,
  previous_expires_at timestamptz, new_expires_at timestamptz, reason text
) language sql stable security definer set search_path = '' as $$
  select p.id, p.paused_at, p.resumed_at, p.days_credited, p.previous_expires_at, p.new_expires_at, p.reason
  from public.subscription_pauses p
  where p.shop_id = p_shop_id and private.can_read_shop_admin(p_shop_id)
  order by p.paused_at desc
  limit 20
$$;

grant execute on function public.pause_subscription(uuid, text) to authenticated;
grant execute on function public.resume_subscription(uuid) to authenticated;
grant execute on function public.shop_pauses(uuid) to authenticated;
