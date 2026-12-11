-- Phases 7, 8 and 10: cash close, statement checks, expenses, stock counts.

create table public.cash_closes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  staff_id uuid not null,
  business_date date not null,
  counted_cash_paisa bigint not null check (counted_cash_paisa >= 0),
  expected_cash_paisa bigint not null, -- computed by the server, never sent to staff
  note text,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, staff_id, business_date)
);

create table public.statement_checks (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  business_date date not null,
  method public.collect_method not null check (method <> 'cash'),
  statement_total_paisa bigint not null check (statement_total_paisa >= 0),
  app_total_paisa bigint not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, business_date, method)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  category text not null check (length(trim(category)) > 0),
  amount_paisa bigint not null check (amount_paisa > 0),
  spent_on date not null,
  note text,
  voided_at timestamptz,
  voided_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index expenses_shop_idx on public.expenses (shop_id, spent_on);

create table public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  count_no bigint not null,
  shop_id uuid not null references public.shops (id),
  status text not null default 'open' check (status in ('open', 'submitted', 'approved', 'rejected')),
  period_from timestamptz not null,
  started_by uuid not null,
  submitted_at timestamptz,
  submitted_by uuid,
  decided_at timestamptz,
  decided_by uuid,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create unique index stock_counts_one_open on public.stock_counts (shop_id) where status in ('open', 'submitted');

create table public.stock_count_items (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.stock_counts (id),
  product_id uuid not null references public.products (id),
  counted_qty integer not null default 0 check (counted_qty >= 0),
  expected_qty integer,
  unit_cost_paisa bigint,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (count_id, product_id)
);

alter table public.cash_closes enable row level security;
alter table public.statement_checks enable row level security;
alter table public.expenses enable row level security;
alter table public.stock_counts enable row level security;
alter table public.stock_count_items enable row level security;

-- cash_closes has no select policy: staff must never read expected_cash_paisa.
-- Reads go through my_cash_closes() and cash_close_report().
create policy statement_checks_select on public.statement_checks for select to authenticated
  using (private.can_read_shop_admin(shop_id) and private.can_read_shop_private(shop_id));
create policy expenses_select on public.expenses for select to authenticated
  using (private.can_read_shop_admin(shop_id) and private.can_read_shop_private(shop_id));
create policy stock_counts_select on public.stock_counts for select to authenticated
  using (private.can_read_shop_admin(shop_id));
create policy stock_count_items_select on public.stock_count_items for select to authenticated
  using (exists (select 1 from public.stock_counts c where c.id = count_id) and private.can_see_product_id(product_id));

-- ---------------------------------------------------------------------------
-- Cash close (CL1)
-- ---------------------------------------------------------------------------

-- Cash in the drawer = cash taken on sales (net of change) + cash due collected − cash refunds.
create function private.expected_cash(p_shop_id uuid, p_staff_id uuid, p_date date)
returns bigint language sql stable security definer set search_path = '' as $$
  select (
    coalesce((select sum(amount_paisa) from public.sale_payments
              where shop_id = p_shop_id and staff_id = p_staff_id and business_date = p_date and method = 'cash'), 0)
  + coalesce((select sum(amount_paisa) from public.customer_payments
              where shop_id = p_shop_id and staff_id = p_staff_id and business_date = p_date and method = 'cash'), 0)
  - coalesce((select sum(refund_total_paisa) from public.customer_returns
              where shop_id = p_shop_id and requested_by = p_staff_id and decided_business_date = p_date
                and status = 'approved' and refund_method = 'cash'), 0)
  )::bigint
$$;

create function public.submit_cash_close(p_shop_id uuid, p_counted_cash_paisa bigint, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_date date := private.dhaka_date();
  v_id uuid;
begin
  v_me := private.require_counter(p_shop_id);
  if p_counted_cash_paisa is null or p_counted_cash_paisa < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  begin
    insert into public.cash_closes (shop_id, staff_id, business_date, counted_cash_paisa, expected_cash_paisa, note, created_by)
    values (p_shop_id, v_me.user_id, v_date, p_counted_cash_paisa,
            private.expected_cash(p_shop_id, v_me.user_id, v_date), p_note, v_me.user_id)
    returning id into v_id;
  exception when unique_violation then
    perform private.fail('ALREADY_CLOSED');
  end;
  perform private.audit('cash_close', 'cash_close', v_id, p_shop_id, null,
    jsonb_build_object('business_date', v_date, 'counted_cash_paisa', p_counted_cash_paisa));
  -- Never return the expected figure.
  return jsonb_build_object('id', v_id, 'business_date', v_date, 'counted_cash_paisa', p_counted_cash_paisa);
end $$;

create function public.my_cash_closes(p_limit integer default 30)
returns table (id uuid, business_date date, counted_cash_paisa bigint, submitted_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.business_date, c.counted_cash_paisa, c.submitted_at
  from public.cash_closes c where c.staff_id = auth.uid()
  order by c.business_date desc limit least(coalesce(p_limit, 30), 365)
$$;

-- Admin view: every staff member who sold, collected or closed that day.
create function public.cash_close_report(p_shop_id uuid, p_date date)
returns table (staff_id uuid, staff_name text, closed boolean, counted_cash_paisa bigint,
               expected_cash_paisa bigint, difference_paisa bigint, submitted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  with people as (
    select s.staff_id from public.sale_payments s where s.shop_id = p_shop_id and s.business_date = p_date
    union select c.staff_id from public.customer_payments c where c.shop_id = p_shop_id and c.business_date = p_date
    union select cc.staff_id from public.cash_closes cc where cc.shop_id = p_shop_id and cc.business_date = p_date
  )
  select pp.staff_id, pr.display_name, cc.id is not null, cc.counted_cash_paisa,
         coalesce(cc.expected_cash_paisa, private.expected_cash(p_shop_id, pp.staff_id, p_date)),
         cc.counted_cash_paisa - cc.expected_cash_paisa, cc.submitted_at
  from people pp
  left join public.profiles pr on pr.user_id = pp.staff_id
  left join public.cash_closes cc on cc.shop_id = p_shop_id and cc.staff_id = pp.staff_id and cc.business_date = p_date
  order by pr.display_name;
end $$;

-- ---------------------------------------------------------------------------
-- Statement check (CL2)
-- ---------------------------------------------------------------------------

create function private.app_total(p_shop_id uuid, p_date date, p_method public.collect_method)
returns bigint language sql stable security definer set search_path = '' as $$
  select (
    coalesce((select sum(amount_paisa) from public.sale_payments
              where shop_id = p_shop_id and business_date = p_date and method::text = p_method::text), 0)
  + coalesce((select sum(amount_paisa) from public.customer_payments
              where shop_id = p_shop_id and business_date = p_date and method = p_method), 0)
  )::bigint
$$;

create function public.save_statement_check(
  p_shop_id uuid, p_date date, p_method public.collect_method, p_statement_total_paisa bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_app bigint;
  v_before jsonb;
begin
  v_me := private.assert_can_write(p_shop_id);
  if v_me.role = 'staff' or (v_me.role = 'depot_admin' and not private.depot_full_view(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  if p_method = 'cash' or p_statement_total_paisa is null or p_statement_total_paisa < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  v_app := private.app_total(p_shop_id, p_date, p_method);
  select to_jsonb(s) into v_before from public.statement_checks s
  where s.shop_id = p_shop_id and s.business_date = p_date and s.method = p_method;
  insert into public.statement_checks (shop_id, business_date, method, statement_total_paisa, app_total_paisa, created_by)
  values (p_shop_id, p_date, p_method, p_statement_total_paisa, v_app, auth.uid())
  on conflict (shop_id, business_date, method) do update
    set statement_total_paisa = excluded.statement_total_paisa, app_total_paisa = excluded.app_total_paisa;
  perform private.audit('statement_check', 'statement_check', null, p_shop_id, v_before,
    jsonb_build_object('business_date', p_date, 'method', p_method, 'statement_total_paisa', p_statement_total_paisa,
                       'app_total_paisa', v_app));
  return jsonb_build_object('app_total_paisa', v_app, 'statement_total_paisa', p_statement_total_paisa,
    'difference_paisa', p_statement_total_paisa - v_app);
end $$;

create function public.statement_report(p_shop_id uuid, p_date date)
returns table (method public.collect_method, app_total_paisa bigint, statement_total_paisa bigint, difference_paisa bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select m.method, private.app_total(p_shop_id, p_date, m.method), s.statement_total_paisa,
         s.statement_total_paisa - private.app_total(p_shop_id, p_date, m.method)
  from (values ('bkash'::public.collect_method), ('nagad'), ('rocket'), ('card_bank')) m (method)
  left join public.statement_checks s on s.shop_id = p_shop_id and s.business_date = p_date and s.method = m.method;
end $$;

-- ---------------------------------------------------------------------------
-- Expenses (OB2)
-- ---------------------------------------------------------------------------

create function public.save_expense(
  p_id uuid, p_shop_id uuid, p_category text, p_amount_paisa bigint, p_spent_on date, p_note text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old public.expenses;
  v_id uuid;
begin
  if p_id is not null then
    select * into v_old from public.expenses where id = p_id for update;
    if v_old.id is null or v_old.voided_at is not null then
      perform private.fail('NOT_FOUND', 'expense');
    end if;
    p_shop_id := v_old.shop_id;
  end if;
  perform private.require_shop_admin(p_shop_id);
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if v_old.id is null then
    insert into public.expenses (shop_id, category, amount_paisa, spent_on, note, created_by)
    values (p_shop_id, trim(p_category), p_amount_paisa, coalesce(p_spent_on, private.dhaka_date()), p_note, auth.uid())
    returning id into v_id;
  else
    update public.expenses set category = trim(p_category), amount_paisa = p_amount_paisa,
      spent_on = coalesce(p_spent_on, spent_on), note = p_note
    where id = v_old.id returning id into v_id;
  end if;
  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'expense', v_id, p_shop_id,
    case when v_old.id is null then null else to_jsonb(v_old) end,
    (select to_jsonb(e) from public.expenses e where e.id = v_id));
  return v_id;
end $$;

create function public.void_expense(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old public.expenses;
begin
  select * into v_old from public.expenses where id = p_id for update;
  if v_old.id is null or v_old.voided_at is not null then
    perform private.fail('NOT_FOUND', 'expense');
  end if;
  perform private.require_shop_admin(v_old.shop_id);
  update public.expenses set voided_at = now(), voided_by = auth.uid() where id = p_id;
  perform private.audit('void', 'expense', p_id, v_old.shop_id, to_jsonb(v_old), jsonb_build_object('voided', true));
end $$;

-- ---------------------------------------------------------------------------
-- Stock counts (CL3)
-- ---------------------------------------------------------------------------

create function private.require_count_admin(p_shop_id uuid)
returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
begin
  select * into v_shop from public.shops where id = p_shop_id;
  v_me := private.assert_can_write(p_shop_id);
  -- Depot admin counts any shop; own-business admins count their shop; partnership view only.
  if not (v_me.role = 'depot_admin' or (v_me.role = 'shop_admin' and v_shop.type = 'own_business')) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return v_me;
end $$;

create function public.start_stock_count(p_shop_id uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_id uuid;
  v_from timestamptz;
begin
  v_me := private.require_count_admin(p_shop_id);
  select coalesce(
    (select max(decided_at) from public.stock_counts where shop_id = p_shop_id and status = 'approved'),
    (select min(created_at) from public.stock_movements where shop_id = p_shop_id),
    now()) into v_from;
  begin
    insert into public.stock_counts (count_no, shop_id, period_from, started_by, note, created_by)
    values (private.next_no(p_shop_id, 'stock_count'), p_shop_id, v_from, v_me.user_id, p_note, v_me.user_id)
    returning id into v_id;
  exception when unique_violation then
    perform private.fail('COUNT_IN_PROGRESS');
  end;
  perform private.audit('start', 'stock_count', v_id, p_shop_id);
  return v_id;
end $$;

-- p_add: add to the counted quantity (one scan = +1); otherwise set it.
create function public.set_count_item(p_count_id uuid, p_product_id uuid, p_qty integer, p_add boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
  v_qty int;
begin
  select * into v_c from public.stock_counts where id = p_count_id;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'count');
  end if;
  perform private.require_count_admin(v_c.shop_id);
  if v_c.status <> 'open' then
    perform private.fail('COUNT_CLOSED');
  end if;
  perform private.product_for_shop(p_product_id, v_c.shop_id);
  insert into public.stock_count_items (count_id, product_id, counted_qty, created_by)
  values (p_count_id, p_product_id, greatest(p_qty, 0), auth.uid())
  on conflict (count_id, product_id) do update
    set counted_qty = greatest(case when p_add then public.stock_count_items.counted_qty + p_qty else p_qty end, 0)
  returning counted_qty into v_qty;
  return v_qty;
end $$;

-- Full count: products with stock that were not scanned are counted as 0.
create function public.submit_stock_count(p_count_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
begin
  select * into v_c from public.stock_counts where id = p_count_id for update;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'count');
  end if;
  perform private.require_count_admin(v_c.shop_id);
  if v_c.status <> 'open' then
    perform private.fail('COUNT_CLOSED');
  end if;
  insert into public.stock_count_items (count_id, product_id, counted_qty, created_by)
  select p_count_id, b.product_id, 0, auth.uid()
  from public.stock_balances b
  where b.shop_id = v_c.shop_id and b.saleable_qty <> 0
  on conflict (count_id, product_id) do nothing;
  update public.stock_count_items i
  set expected_qty = private.qty(v_c.shop_id, i.product_id),
      unit_cost_paisa = private.avg_cost(v_c.shop_id, i.product_id)
  where i.count_id = p_count_id;
  update public.stock_counts set status = 'submitted', submitted_at = now(), submitted_by = auth.uid() where id = p_count_id;
  perform private.audit('submit', 'stock_count', p_count_id, v_c.shop_id);
end $$;

-- Missing-stock report: received − returned − sold (since the last approved count) vs counted.
create function public.stock_count_report(p_count_id uuid)
returns table (product_id uuid, product_name text, received_qty integer, returned_qty integer, sold_qty integer,
               other_qty integer, expected_qty integer, counted_qty integer, missing_qty integer,
               unit_cost_paisa bigint, missing_value_paisa bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
begin
  select * into v_c from public.stock_counts where id = p_count_id;
  if v_c.id is null or not (private.is_admin() and private.can_read_shop(v_c.shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select i.product_id, p.name,
    coalesce(sum(m.qty) filter (where m.qty > 0 and m.type in ('opening_stock', 'invoice_receive', 'own_purchase', 'company_purchase', 'shortage_resolve')), 0)::int,
    coalesce(-sum(m.qty) filter (where m.type in ('shop_return_out')), 0)::int,
    coalesce(-sum(m.qty) filter (where m.type in ('sale', 'incentive', 'invoice_out')), 0)::int,
    coalesce(sum(m.qty) filter (where m.type not in ('opening_stock', 'invoice_receive', 'own_purchase', 'company_purchase',
                                                       'shortage_resolve', 'shop_return_out', 'sale', 'incentive', 'invoice_out')), 0)::int,
    coalesce(i.expected_qty, private.qty(v_c.shop_id, i.product_id)),
    i.counted_qty,
    (coalesce(i.expected_qty, private.qty(v_c.shop_id, i.product_id)) - i.counted_qty),
    coalesce(i.unit_cost_paisa, private.avg_cost(v_c.shop_id, i.product_id)),
    (coalesce(i.expected_qty, private.qty(v_c.shop_id, i.product_id)) - i.counted_qty)::bigint
      * coalesce(i.unit_cost_paisa, private.avg_cost(v_c.shop_id, i.product_id))
  from public.stock_count_items i
  join public.products p on p.id = i.product_id
  left join public.stock_movements m on m.shop_id = v_c.shop_id and m.product_id = i.product_id
    and m.bucket = 'saleable' and m.created_at >= v_c.period_from
    and m.created_at <= coalesce(v_c.submitted_at, now())
  where i.count_id = p_count_id
  group by i.id, i.product_id, p.name, i.expected_qty, i.counted_qty, i.unit_cost_paisa
  order by (coalesce(i.expected_qty, 0) - i.counted_qty) desc, p.name;
end $$;

-- Staff on duty during the counted period (from sessions).
create function public.stock_count_staff(p_count_id uuid)
returns table (user_id uuid, display_name text, sessions integer, hours numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
begin
  select * into v_c from public.stock_counts where id = p_count_id;
  if v_c.id is null or not (private.is_admin() and private.can_read_shop(v_c.shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select s.user_id, p.display_name, count(*)::int,
    round(sum(extract(epoch from (least(coalesce(s.logout_at, s.last_seen_at), coalesce(v_c.submitted_at, now())) -
                                   greatest(s.login_at, v_c.period_from)))) / 3600.0, 2)
  from public.staff_sessions s join public.profiles p on p.user_id = s.user_id
  where s.shop_id = v_c.shop_id
    and s.login_at < coalesce(v_c.submitted_at, now())
    and coalesce(s.logout_at, s.last_seen_at) > v_c.period_from
  group by s.user_id, p.display_name
  order by p.display_name;
end $$;

-- Approve: write count_adjustment movements for the differences found at submit.
create function public.decide_stock_count(p_count_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
  v_item public.stock_count_items;
  v_delta int;
begin
  select * into v_c from public.stock_counts where id = p_count_id for update;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'count');
  end if;
  perform private.require_count_admin(v_c.shop_id);
  if v_c.status <> 'submitted' then
    perform private.fail('COUNT_NOT_SUBMITTED');
  end if;
  if p_approve then
    perform private.lock_stock(v_c.shop_id, array(select product_id from public.stock_count_items where count_id = p_count_id));
    for v_item in select * from public.stock_count_items where count_id = p_count_id order by product_id loop
      v_delta := v_item.counted_qty - coalesce(v_item.expected_qty, 0);
      if v_delta > 0 then
        perform private.move(v_c.shop_id, v_item.product_id, 'saleable', v_delta,
          coalesce(v_item.unit_cost_paisa, private.avg_cost(v_c.shop_id, v_item.product_id)),
          'count_adjustment', 'stock_counts', v_c.id);
      elsif v_delta < 0 then
        perform private.take(v_c.shop_id, v_item.product_id, -v_delta, 'count_adjustment', 'stock_counts', v_c.id);
      end if;
    end loop;
  end if;
  update public.stock_counts set status = case when p_approve then 'approved' else 'rejected' end,
    decided_at = now(), decided_by = auth.uid(), note = coalesce(p_note, note)
  where id = p_count_id;
  perform private.audit(case when p_approve then 'approve' else 'reject' end, 'stock_count', p_count_id, v_c.shop_id,
    null, jsonb_build_object('note', p_note));
end $$;
