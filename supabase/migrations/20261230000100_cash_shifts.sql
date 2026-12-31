-- Cash shifts: opening cash is counted, and one person is responsible for one drawer.
-- Off by default (`cash_shift_required`), turned on per shop.

insert into public.business_rules (key, value) values
  ('cash_shift_required', 'false'),
  ('cash_drawers', '1')
on conflict (key, shop_id) do nothing;

create table public.cash_shifts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  drawer_no integer not null check (drawer_no between 1 and 20),
  staff_id uuid not null,
  business_date date not null,
  opening_cash_paisa bigint not null check (opening_cash_paisa >= 0),
  opened_at timestamptz not null default now(),
  counted_cash_paisa bigint check (counted_cash_paisa >= 0),
  expected_cash_paisa bigint, -- fixed at close; never sent to staff
  closed_at timestamptz,
  closed_by uuid,
  handover_approved_by uuid,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid,
  check ((closed_at is null) = (counted_cash_paisa is null)),
  check ((closed_at is null) = (expected_cash_paisa is null))
);
create unique index cash_shifts_one_per_drawer on public.cash_shifts (shop_id, drawer_no) where closed_at is null;
create unique index cash_shifts_one_per_person on public.cash_shifts (staff_id) where closed_at is null;
create index cash_shifts_shop_date_idx on public.cash_shifts (shop_id, business_date);

-- No select policy, like cash_closes: staff must never read expected_cash_paisa.
alter table public.cash_shifts enable row level security;

alter table public.sales add column shift_id uuid references public.cash_shifts (id);
alter table public.customer_payments add column shift_id uuid references public.cash_shifts (id);
alter table public.customer_returns add column shift_id uuid references public.cash_shifts (id);
create index sales_shift_idx on public.sales (shift_id) where shift_id is not null;
create index customer_payments_shift_idx on public.customer_payments (shift_id) where shift_id is not null;
create index customer_returns_shift_idx on public.customer_returns (shift_id) where shift_id is not null;

-- ---------------------------------------------------------------------------
-- Every sale, due payment and cash refund belongs to the open shift
-- ---------------------------------------------------------------------------

create function private.shift_required(p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.rule_text('cash_shift_required', p_shop_id), 'false') = 'true'
$$;

-- The share lock makes a sale and a close of the same shift wait for each other,
-- so a sale is always inside the expected cash or refused.
create function private.stamp_shift()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select s.id into new.shift_id from public.cash_shifts s
  where s.shop_id = new.shop_id and s.staff_id = new.staff_id and s.closed_at is null
  for share;
  if new.shift_id is null and private.shift_required(new.shop_id) then
    perform private.fail('SHIFT_REQUIRED');
  end if;
  return new;
end $$;
create trigger stamp_shift before insert on public.sales
  for each row execute function private.stamp_shift();
create trigger stamp_shift before insert on public.customer_payments
  for each row execute function private.stamp_shift();

-- The refund leaves the drawer of whoever took the return, else of the admin who approved it,
-- else the only open drawer. With several drawers open and none of theirs, nobody is charged by guesswork.
create function private.stamp_refund_shift()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if new.status = 'approved' and old.status <> 'approved' and new.refund_method = 'cash' and new.refund_total_paisa > 0 then
    select s.id into v_id from public.cash_shifts s
    where s.shop_id = new.shop_id and s.closed_at is null
      and (s.staff_id in (new.requested_by, new.decided_by)
           or (select count(*) from public.cash_shifts o where o.shop_id = new.shop_id and o.closed_at is null) = 1)
    order by (s.staff_id = new.requested_by) desc
    limit 1 for share;
    if v_id is null and private.shift_required(new.shop_id) then
      perform private.fail('SHIFT_REQUIRED');
    end if;
    new.shift_id := v_id;
  end if;
  return new;
end $$;
create trigger stamp_refund_shift before update on public.customer_returns
  for each row execute function private.stamp_refund_shift();

create function private.shift_expected(p_shift_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select (
    (select opening_cash_paisa from public.cash_shifts where id = p_shift_id)
  + coalesce((select sum(p.amount_paisa) from public.sale_payments p join public.sales s on s.id = p.sale_id
              where s.shift_id = p_shift_id and p.method = 'cash'), 0)
  + coalesce((select sum(amount_paisa) from public.customer_payments
              where shift_id = p_shift_id and method = 'cash'), 0)
  - coalesce((select sum(refund_total_paisa) from public.customer_returns
              where shift_id = p_shift_id and status = 'approved' and refund_method = 'cash'), 0)
  )::bigint
$$;

-- ---------------------------------------------------------------------------
-- Start, close, hand over
-- ---------------------------------------------------------------------------

create function private.drawer_count(p_shop_id uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select least(greatest(coalesce(floor((private.rule_text('cash_drawers', p_shop_id))::numeric), 1), 1), 20)::integer
$$;

create function private.open_shift(p_shop_id uuid, p_drawer_no integer, p_opening bigint, p_approved_by uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.cash_shifts (shop_id, drawer_no, staff_id, business_date, opening_cash_paisa, handover_approved_by, created_by)
  values (p_shop_id, p_drawer_no, auth.uid(), private.dhaka_date(), p_opening, p_approved_by, auth.uid())
  returning id into v_id;
  perform private.audit('open', 'cash_shift', v_id, p_shop_id, null,
    jsonb_build_object('drawer_no', p_drawer_no, 'opening_cash_paisa', p_opening));
  return v_id;
end $$;

-- The caller holds the row lock on the shift.
create function private.end_shift(p_shift public.cash_shifts, p_counted bigint, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.cash_shifts
  set counted_cash_paisa = p_counted, expected_cash_paisa = private.shift_expected(p_shift.id),
      closed_at = now(), closed_by = auth.uid(), note = nullif(trim(coalesce(p_note, '')), '')
  where id = p_shift.id;
  perform private.audit('close', 'cash_shift', p_shift.id, p_shift.shop_id, null,
    jsonb_build_object('drawer_no', p_shift.drawer_no, 'staff_id', p_shift.staff_id, 'counted_cash_paisa', p_counted));
end $$;

create function public.start_shift(p_shop_id uuid, p_drawer_no integer, p_opening_cash_paisa bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
begin
  v_me := private.require_counter(p_shop_id);
  if p_opening_cash_paisa is null or p_opening_cash_paisa < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if p_drawer_no is null or p_drawer_no < 1 or p_drawer_no > private.drawer_count(p_shop_id) then
    perform private.fail('NOT_FOUND', 'drawer');
  end if;
  if exists (select 1 from public.cash_shifts where staff_id = v_me.user_id and closed_at is null) then
    perform private.fail('SHIFT_OPEN');
  end if;
  begin
    return private.open_shift(p_shop_id, p_drawer_no, p_opening_cash_paisa);
  exception when unique_violation then
    perform private.fail('DRAWER_TAKEN');
  end;
  return null;
end $$;

-- The person who holds the drawer closes it; a shop admin can close any in the shop.
create function public.close_shift(p_shift_id uuid, p_counted_cash_paisa bigint, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_s public.cash_shifts;
begin
  select * into v_s from public.cash_shifts where id = p_shift_id for update;
  if v_s.id is null then
    perform private.fail('NOT_FOUND', 'shift');
  end if;
  v_me := private.require_counter(v_s.shop_id);
  if v_s.staff_id <> v_me.user_id and v_me.role <> 'shop_admin' then
    perform private.fail('NOT_PERMITTED');
  end if;
  if v_s.closed_at is not null then
    perform private.fail('SHIFT_CLOSED');
  end if;
  if p_counted_cash_paisa is null or p_counted_cash_paisa < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  perform private.end_shift(v_s, p_counted_cash_paisa, p_note);
end $$;

-- A wrong PIN is returned, not raised, so the failed attempt is kept (as in approve_wholesale).
create function public.take_over_shift(p_shift_id uuid, p_counted_cash_paisa bigint, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_s public.cash_shifts;
  v_admin uuid;
  v_id uuid;
begin
  select * into v_s from public.cash_shifts where id = p_shift_id for update;
  if v_s.id is null then
    perform private.fail('NOT_FOUND', 'shift');
  end if;
  v_me := private.require_counter(v_s.shop_id);
  if v_s.closed_at is not null then
    perform private.fail('SHIFT_CLOSED');
  end if;
  if p_counted_cash_paisa is null or p_counted_cash_paisa < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if exists (select 1 from public.cash_shifts where staff_id = v_me.user_id and closed_at is null) then
    perform private.fail('SHIFT_OPEN');
  end if;

  if v_me.role = 'shop_admin' then
    v_admin := v_me.user_id;
  else
    if (select count(*) from public.pin_attempts
        where user_id = v_me.user_id and not succeeded and created_at > now() - interval '10 minutes') >= 5 then
      return jsonb_build_object('ok', false, 'error', 'PIN_LOCKED');
    end if;
    select p.user_id into v_admin from public.profiles p
    where p.is_active and p.approval_pin_hash is not null and p.role = 'shop_admin' and p.shop_id = v_s.shop_id
      and p.approval_pin_hash = extensions.crypt(coalesce(p_pin, ''), p.approval_pin_hash)
    limit 1;
    insert into public.pin_attempts (shop_id, user_id, succeeded, created_by)
    values (v_s.shop_id, v_me.user_id, v_admin is not null, v_me.user_id);
    if v_admin is null then
      return jsonb_build_object('ok', false, 'error', 'INVALID_PIN');
    end if;
  end if;

  perform private.end_shift(v_s, p_counted_cash_paisa, null);
  v_id := private.open_shift(v_s.shop_id, v_s.drawer_no, p_counted_cash_paisa, v_admin);
  return jsonb_build_object('ok', true, 'shift_id', v_id);
end $$;

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------

-- What the counter may know: who holds each drawer. No expected cash.
create function public.cash_drawers(p_shop_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.my_shop_id() is distinct from p_shop_id or not private.can_read_shop(p_shop_id) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return jsonb_build_object(
    'required', private.shift_required(p_shop_id),
    'drawers', (
      select jsonb_agg(jsonb_build_object(
        'drawer_no', n.no, 'shift_id', s.id, 'staff_name', p.display_name, 'opened_at', s.opened_at,
        'mine', coalesce(s.staff_id = auth.uid(), false),
        'opening_cash_paisa', case when s.staff_id = auth.uid() then s.opening_cash_paisa end) order by n.no)
      from (
        select generate_series(1, private.drawer_count(p_shop_id)) as no
        union
        -- a drawer still open after the number of drawers was lowered
        select c.drawer_no from public.cash_shifts c where c.shop_id = p_shop_id and c.closed_at is null
      ) n
      left join public.cash_shifts s on s.shop_id = p_shop_id and s.drawer_no = n.no and s.closed_at is null
      left join public.profiles p on p.user_id = s.staff_id));
end $$;

create function public.my_shifts(p_limit integer default 30)
returns table (id uuid, drawer_no integer, opened_at timestamptz, closed_at timestamptz,
               opening_cash_paisa bigint, counted_cash_paisa bigint)
language sql stable security definer set search_path = '' as $$
  select s.id, s.drawer_no, s.opened_at, s.closed_at, s.opening_cash_paisa, s.counted_cash_paisa
  from public.cash_shifts s
  where s.staff_id = auth.uid() and s.closed_at is not null
  order by s.opened_at desc limit least(coalesce(p_limit, 30), 365)
$$;

-- Admin view: shifts started that day, and any still open from before.
create function public.shift_report(p_shop_id uuid, p_date date)
returns table (id uuid, drawer_no integer, staff_name text, opened_at timestamptz, closed_at timestamptz,
               opening_cash_paisa bigint, counted_cash_paisa bigint, expected_cash_paisa bigint, difference_paisa bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select s.id, s.drawer_no, p.display_name, s.opened_at, s.closed_at, s.opening_cash_paisa, s.counted_cash_paisa,
         coalesce(s.expected_cash_paisa, private.shift_expected(s.id)), s.counted_cash_paisa - s.expected_cash_paisa
  from public.cash_shifts s left join public.profiles p on p.user_id = s.staff_id
  where s.shop_id = p_shop_id
    and (s.business_date = p_date or (s.closed_at is null and s.business_date < p_date))
  order by s.opened_at;
end $$;

revoke execute on function
  private.stamp_shift(), private.stamp_refund_shift(), private.shift_expected(uuid),
  private.open_shift(uuid, integer, bigint, uuid), private.end_shift(public.cash_shifts, bigint, text)
  from public, anon, authenticated;
revoke execute on function
  public.start_shift(uuid, integer, bigint), public.close_shift(uuid, bigint, text), public.take_over_shift(uuid, bigint, text),
  public.cash_drawers(uuid), public.my_shifts(integer), public.shift_report(uuid, date)
  from public, anon;
grant execute on function
  public.start_shift(uuid, integer, bigint), public.close_shift(uuid, bigint, text), public.take_over_shift(uuid, bigint, text),
  public.cash_drawers(uuid), public.my_shifts(integer), public.shift_report(uuid, date)
  to authenticated;
