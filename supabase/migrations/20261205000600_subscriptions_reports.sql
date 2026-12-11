-- Phases 8, 9 and 10: P&L, subscriptions, reports.
-- Report functions are SECURITY INVOKER unless noted, so RLS (and D11) apply.

create table public.subscription_renewals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  plan text not null check (plan in ('monthly', 'yearly')),
  amount_paisa bigint not null check (amount_paisa >= 0),
  period_from date not null,
  period_to date not null,
  previous_expires_at timestamptz,
  new_expires_at timestamptz not null,
  renewed_by uuid not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index subscription_renewals_shop_idx on public.subscription_renewals (shop_id, created_at desc);

alter table public.subscription_renewals enable row level security;
create policy subscription_renewals_select on public.subscription_renewals for select to authenticated
  using (private.can_read_shop_admin(shop_id));

-- expires_at is the start (Dhaka midnight) of the expiry date.
create function public.renew_subscription(p_shop_id uuid, p_plan text, p_amount_paisa bigint, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_shop public.shops;
  v_base timestamptz;
  v_new timestamptz;
  v_id uuid;
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  select * into v_shop from public.shops where id = p_shop_id for update;
  if v_shop.id is null or v_shop.type <> 'own_business' then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if p_plan not in ('monthly', 'yearly') then
    perform private.fail('INVALID_PLAN');
  end if;
  if p_amount_paisa is null or p_amount_paisa < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  v_base := case when v_shop.expires_at is not null and v_shop.expires_at > now() then v_shop.expires_at
                 else private.dhaka_start(private.dhaka_date()) end;
  v_new := ((v_base at time zone 'Asia/Dhaka')
            + case when p_plan = 'yearly' then interval '1 year' else interval '1 month' end) at time zone 'Asia/Dhaka';
  insert into public.subscription_renewals (shop_id, plan, amount_paisa, period_from, period_to,
    previous_expires_at, new_expires_at, renewed_by, note, created_by)
  values (p_shop_id, p_plan, p_amount_paisa, private.dhaka_date(v_base), private.dhaka_date(v_new),
    v_shop.expires_at, v_new, auth.uid(), p_note, auth.uid())
  returning id into v_id;
  update public.shops set expires_at = v_new where id = p_shop_id;
  perform private.audit('renew', 'shop', p_shop_id, p_shop_id, jsonb_build_object('expires_at', v_shop.expires_at),
    jsonb_build_object('expires_at', v_new, 'plan', p_plan, 'amount_paisa', p_amount_paisa));
  return jsonb_build_object('id', v_id, 'expires_at', v_new);
end $$;

create function public.set_shop_expiry(p_shop_id uuid, p_expires_on date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_shop public.shops;
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  select * into v_shop from public.shops where id = p_shop_id for update;
  if v_shop.id is null or v_shop.type <> 'own_business' then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  update public.shops set expires_at = case when p_expires_on is null then null else private.dhaka_start(p_expires_on) end
  where id = p_shop_id;
  perform private.audit('set_expiry', 'shop', p_shop_id, p_shop_id, jsonb_build_object('expires_at', v_shop.expires_at),
    jsonb_build_object('expires_on', p_expires_on));
end $$;

-- ---------------------------------------------------------------------------
-- P&L (OB2, PT2) — identical for the depot and the partner.
-- ---------------------------------------------------------------------------

create function public.shop_pnl(p_shop_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_shop public.shops;
  v_sales bigint;
  v_cogs bigint;
  v_ret_sales bigint;
  v_ret_cost bigint;
  v_expenses bigint;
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

  v_gross := (v_sales - v_ret_sales) - (v_cogs - v_ret_cost);
  v_net := v_gross - v_expenses;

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
    'expenses_paisa', v_expenses, 'net_profit_paisa', v_net,
    'share_pct', v_pct, 'depot_share_paisa', v_depot,
    'partner_share_paisa', case when v_depot is null then null else v_net - v_depot end
  );
end $$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------

create function private.period_key(p_date date, p_group text)
returns text language sql immutable as $$
  select case p_group when 'year' then to_char(p_date, 'YYYY') when 'month' then to_char(p_date, 'YYYY-MM')
              else to_char(p_date, 'YYYY-MM-DD') end
$$;

create function public.report_sales(p_shop_id uuid, p_from date, p_to date, p_group text default 'day')
returns table (period text, shop_id uuid, bills bigint, items_qty bigint, sales_paisa bigint, cogs_paisa bigint,
               gross_profit_paisa bigint, incentive_qty bigint, incentive_cost_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select private.period_key(si.business_date, p_group), si.shop_id,
    count(distinct si.sale_id), sum(si.qty)::bigint, sum(si.line_total_paisa)::bigint,
    sum(si.qty::bigint * si.unit_cost_paisa)::bigint,
    (sum(si.line_total_paisa) - sum(si.qty::bigint * si.unit_cost_paisa))::bigint,
    coalesce(sum(si.qty) filter (where si.is_incentive), 0)::bigint,
    coalesce(sum(si.qty::bigint * si.unit_cost_paisa) filter (where si.is_incentive), 0)::bigint
  from public.sale_items si
  where si.business_date between p_from and p_to and (p_shop_id is null or si.shop_id = p_shop_id)
  group by 1, 2
  order by 1, 2
$$;

create function public.report_payments(p_shop_id uuid, p_from date, p_to date)
returns table (method public.sale_payment_method, amount_paisa bigint, count bigint)
language sql stable security invoker set search_path = '' as $$
  select sp.method, sum(sp.amount_paisa)::bigint, count(*)
  from public.sale_payments sp
  where sp.shop_id = p_shop_id and sp.business_date between p_from and p_to
  group by 1 order by 1
$$;

create function public.report_purchases(p_shop_id uuid, p_from date, p_to date, p_group text default 'day')
returns table (period text, source text, docs bigint, qty bigint, amount_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select private.period_key(private.dhaka_date(p.created_at), p_group), p.kind,
         count(distinct p.id), coalesce(sum(pi.qty), 0)::bigint, coalesce(sum(pi.line_total_paisa), 0)::bigint
  from public.purchases p join public.purchase_items pi on pi.purchase_id = p.id
  where p.shop_id = p_shop_id and p.voided_at is null
    and private.dhaka_date(p.created_at) between p_from and p_to
  group by 1, 2
  union all
  select private.period_key(private.dhaka_date(i.received_at), p_group), 'invoice',
         count(distinct i.id), coalesce(sum(ii.received_qty), 0)::bigint,
         coalesce(sum(ii.received_qty::bigint * ii.unit_price_paisa), 0)::bigint
  from public.depot_invoices i join public.depot_invoice_items ii on ii.invoice_id = i.id
  where i.shop_id = p_shop_id and i.received_at is not null
    and private.dhaka_date(i.received_at) between p_from and p_to
  group by 1, 2
  order by 1, 2
$$;

create function public.report_expenses(p_shop_id uuid, p_from date, p_to date)
returns table (category text, count bigint, amount_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select e.category, count(*), sum(e.amount_paisa)::bigint
  from public.expenses e
  where e.shop_id = p_shop_id and e.voided_at is null and e.spent_on between p_from and p_to
  group by 1 order by 3 desc
$$;

create function public.report_incentives(p_shop_id uuid, p_from date, p_to date)
returns table (product_id uuid, product_name text, qty bigint, cost_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select si.product_id, si.product_name, sum(si.qty)::bigint, sum(si.qty::bigint * si.unit_cost_paisa)::bigint
  from public.sale_items si
  where si.shop_id = p_shop_id and si.is_incentive and si.business_date between p_from and p_to
  group by 1, 2 order by 3 desc
$$;

create function public.report_top_customers(p_shop_id uuid, p_from date, p_to date, p_limit integer default 20)
returns table (customer_id uuid, name text, phone text, bills bigint, sales_paisa bigint, due_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name, c.phone, count(s.id), coalesce(sum(s.total_paisa), 0)::bigint,
    coalesce((select sum(e.amount_paisa) from public.customer_ledger_entries e where e.customer_id = c.id), 0)::bigint
  from public.customers c
  join public.sales s on s.customer_id = c.id and s.business_date between p_from and p_to
  where c.shop_id = p_shop_id
  group by c.id, c.name, c.phone
  order by 5 desc
  limit least(coalesce(p_limit, 20), 200)
$$;

create function public.report_staff_sales(p_shop_id uuid, p_from date, p_to date)
returns table (business_date date, staff_id uuid, staff_name text, method public.sale_payment_method,
               bills bigint, amount_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select sp.business_date, sp.staff_id, pr.display_name, sp.method, count(distinct sp.sale_id), sum(sp.amount_paisa)::bigint
  from public.sale_payments sp left join public.profiles pr on pr.user_id = sp.staff_id
  where sp.shop_id = p_shop_id and sp.business_date between p_from and p_to
  group by 1, 2, 3, 4 order by 1 desc, 3, 4
$$;

create function public.report_staff_hours(p_shop_id uuid, p_from date, p_to date)
returns table (business_date date, user_id uuid, display_name text, sessions bigint, first_login timestamptz,
               last_logout timestamptz, minutes bigint, open_session boolean)
language sql stable security invoker set search_path = '' as $$
  select private.dhaka_date(s.login_at), s.user_id, pr.display_name, count(*), min(s.login_at),
    max(coalesce(s.logout_at, s.last_seen_at)),
    round(sum(extract(epoch from (coalesce(s.logout_at, s.last_seen_at) - s.login_at))) / 60)::bigint,
    bool_or(s.logout_at is null)
  from public.staff_sessions s left join public.profiles pr on pr.user_id = s.user_id
  where s.shop_id = p_shop_id and private.dhaka_date(s.login_at) between p_from and p_to
  group by 1, 2, 3 order by 1 desc, 3
$$;

-- Fast and slow movers across the shops the caller can see.
create function public.report_product_movement(p_shop_id uuid, p_from date, p_to date)
returns table (product_id uuid, product_name text, sold_qty bigint, sales_paisa bigint, shops bigint, stock_qty bigint)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.name,
    coalesce(sum(si.qty), 0)::bigint, coalesce(sum(si.line_total_paisa), 0)::bigint,
    count(distinct si.shop_id),
    (select coalesce(sum(b.saleable_qty), 0) from public.stock_balances b
     where b.product_id = p.id and b.shop_id <> private.depot_id() and (p_shop_id is null or b.shop_id = p_shop_id))::bigint
  from public.products p
  left join public.sale_items si on si.product_id = p.id and si.business_date between p_from and p_to
    and (p_shop_id is null or si.shop_id = p_shop_id)
  where p.is_active
  group by p.id, p.name
  order by 3 desc, 2
$$;

create function public.report_shop_ranking(p_from date, p_to date)
returns table (shop_id uuid, shop_name text, shop_type public.shop_type, purchases_paisa bigint, sales_paisa bigint,
               bills bigint, due_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, s.type,
    (coalesce((select sum(i.received_total_paisa) from public.depot_invoices i
               where i.shop_id = s.id and i.received_at is not null
                 and private.dhaka_date(i.received_at) between p_from and p_to), 0)
     + coalesce((select sum(p.total_paisa) from public.purchases p
                 where p.shop_id = s.id and p.voided_at is null
                   and private.dhaka_date(p.created_at) between p_from and p_to), 0))::bigint,
    coalesce((select sum(si.line_total_paisa) from public.sale_items si
              where si.shop_id = s.id and si.business_date between p_from and p_to), 0)::bigint,
    coalesce((select count(distinct si.sale_id) from public.sale_items si
              where si.shop_id = s.id and si.business_date between p_from and p_to), 0)::bigint,
    coalesce((select sum(e.amount_paisa) from public.shop_ledger_entries e where e.shop_id = s.id), 0)::bigint
  from public.shops s
  where s.type <> 'depot'
  order by 5 desc
$$;

create function public.depot_overview(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_depot uuid := private.depot_id();
begin
  if not private.is_depot_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  return jsonb_build_object(
    'purchases_paisa', coalesce((select sum(total_paisa) from public.purchases
      where shop_id = v_depot and voided_at is null and private.dhaka_date(created_at) between p_from and p_to), 0),
    'invoiced_paisa', coalesce((select sum(total_paisa) from public.depot_invoices
      where private.dhaka_date(created_at) between p_from and p_to), 0),
    'received_sales_paisa', coalesce((select sum(ii.received_qty::bigint * ii.unit_price_paisa)
      from public.depot_invoice_items ii join public.depot_invoices i on i.id = ii.invoice_id
      where i.received_at is not null and private.dhaka_date(i.received_at) between p_from and p_to), 0),
    'received_cogs_paisa', coalesce((select sum(ii.received_qty::bigint * ii.unit_cost_paisa)
      from public.depot_invoice_items ii join public.depot_invoices i on i.id = ii.invoice_id
      where i.received_at is not null and private.dhaka_date(i.received_at) between p_from and p_to), 0),
    'return_credits_paisa', coalesce((select sum(credit_total_paisa) from public.shop_returns
      where private.dhaka_date(created_at) between p_from and p_to), 0),
    'written_off_paisa', coalesce((select sum(sh.qty::bigint * ii.unit_cost_paisa)
      from public.invoice_shortages sh join public.depot_invoice_items ii on ii.id = sh.invoice_item_id
      where sh.resolution = 'write_off' and private.dhaka_date(sh.resolved_at) between p_from and p_to), 0),
    'payments_paisa', coalesce((select sum(amount_paisa) from public.shop_payments
      where private.dhaka_date(received_at) between p_from and p_to), 0),
    'dues_paisa', coalesce((select sum(amount_paisa) from public.shop_ledger_entries), 0),
    'stock_value_paisa', coalesce((select sum(qty::bigint * unit_cost_paisa) from public.stock_movements
      where shop_id = v_depot and bucket = 'saleable'), 0),
    'damaged_qty', coalesce((select sum(qty) from public.stock_movements where shop_id = v_depot and bucket = 'damaged'), 0),
    'returned_qty', coalesce((select sum(qty) from public.stock_movements where shop_id = v_depot and bucket = 'returned'), 0),
    'open_shortages', (select count(*) from public.invoice_shortages where resolution is null),
    'pending_returns', (select count(*) from public.shop_returns where status = 'pending')
  );
end $$;

-- Shops expiring within 7 days or already in grace / locked (depot dashboard).
create function public.expiring_shops()
returns table (shop_id uuid, name text, expires_at timestamptz, status text)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, s.expires_at, private.shop_status(s.id)
  from public.shops s
  where s.type = 'own_business' and s.expires_at is not null and s.expires_at < now() + interval '7 days'
  order by s.expires_at
$$;
