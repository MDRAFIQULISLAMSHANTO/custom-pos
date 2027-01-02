-- Option: a cash expense paid from the drawer lowers that shift's expected cash. Off by default,
-- and only meaningful where shifts are on (`cash_shift_required`).
insert into public.business_rules (key, value) values ('expenses_from_drawer', 'false')
on conflict (key, shop_id) do nothing;

alter table public.expenses add column shift_id uuid references public.cash_shifts (id);
create index expenses_shift_idx on public.expenses (shift_id) where shift_id is not null;
-- Fixed at close like the expected cash, so a later correction never rewrites a closed shift.
alter table public.cash_shifts add column expenses_paisa bigint;

create function private.shift_expenses(p_shift_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_paisa), 0)::bigint from public.expenses where shift_id = p_shift_id and voided_at is null
$$;

create or replace function private.shift_expected(p_shift_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select (
    (select opening_cash_paisa from public.cash_shifts where id = p_shift_id)
  + coalesce((select sum(p.amount_paisa) from public.sale_payments p join public.sales s on s.id = p.sale_id
              where s.shift_id = p_shift_id and p.method = 'cash'), 0)
  + coalesce((select sum(amount_paisa) from public.customer_payments
              where shift_id = p_shift_id and method = 'cash'), 0)
  - coalesce((select sum(refund_total_paisa) from public.customer_returns
              where shift_id = p_shift_id and status = 'approved' and refund_method = 'cash'), 0)
  - private.shift_expenses(p_shift_id)
  )::bigint
$$;

create or replace function private.end_shift(p_shift public.cash_shifts, p_counted bigint, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.cash_shifts
  set counted_cash_paisa = p_counted, expected_cash_paisa = private.shift_expected(p_shift.id),
      expenses_paisa = private.shift_expenses(p_shift.id),
      closed_at = now(), closed_by = auth.uid(), note = nullif(trim(coalesce(p_note, '')), '')
  where id = p_shift.id;
  perform private.audit('close', 'cash_shift', p_shift.id, p_shift.shop_id, null,
    jsonb_build_object('drawer_no', p_shift.drawer_no, 'staff_id', p_shift.staff_id, 'counted_cash_paisa', p_counted));
end $$;

drop function public.save_expense(uuid, uuid, text, bigint, date, text);
-- p_from_drawer: true paid from the drawer, false not, null leaves it as it was.
create function public.save_expense(
  p_id uuid, p_shop_id uuid, p_category text, p_amount_paisa bigint, p_spent_on date, p_note text default null,
  p_from_drawer boolean default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old public.expenses;
  v_id uuid;
  v_shift uuid;
  v_day date;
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
  -- The shift lock makes an expense and a close wait for each other: it is in the expected cash or refused.
  if v_old.shift_id is not null and p_from_drawer is distinct from false then
    select s.id, s.business_date into v_shift, v_day from public.cash_shifts s where s.id = v_old.shift_id for share;
  elsif p_from_drawer then
    if coalesce(private.rule_text('expenses_from_drawer', p_shop_id), 'false') <> 'true' then
      perform private.fail('NOT_PERMITTED');
    end if;
    -- The admin's own drawer, else the only open one. With several open and none theirs, nobody is charged by guesswork.
    select s.id, s.business_date into v_shift, v_day from public.cash_shifts s
     where s.shop_id = p_shop_id and s.closed_at is null
       and (s.staff_id = auth.uid()
            or (select count(*) from public.cash_shifts o where o.shop_id = p_shop_id and o.closed_at is null) = 1)
     order by (s.staff_id = auth.uid()) desc limit 1 for share;
    if v_shift is null then
      perform private.fail('SHIFT_REQUIRED');
    end if;
  elsif v_old.shift_id is not null then
    perform 1 from public.cash_shifts s where s.id = v_old.shift_id for share;
  end if;
  -- Money cannot leave a drawer before it was opened.
  if v_shift is not null and coalesce(p_spent_on, v_old.spent_on, private.dhaka_date()) < v_day then
    perform private.fail('INVALID_DATE');
  end if;
  if v_old.id is null then
    insert into public.expenses (shop_id, category, amount_paisa, spent_on, note, shift_id, created_by)
    values (p_shop_id, trim(p_category), p_amount_paisa, coalesce(p_spent_on, private.dhaka_date()), p_note, v_shift, auth.uid())
    returning id into v_id;
  else
    update public.expenses set category = trim(p_category), amount_paisa = p_amount_paisa,
      spent_on = coalesce(p_spent_on, spent_on), note = p_note, shift_id = v_shift
    where id = v_old.id returning id into v_id;
  end if;
  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'expense', v_id, p_shop_id,
    case when v_old.id is null then null else to_jsonb(v_old) end,
    (select to_jsonb(e) from public.expenses e where e.id = v_id));
  return v_id;
end $$;

create or replace function public.void_expense(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old public.expenses;
begin
  select * into v_old from public.expenses where id = p_id for update;
  if v_old.id is null or v_old.voided_at is not null then
    perform private.fail('NOT_FOUND', 'expense');
  end if;
  perform private.require_shop_admin(v_old.shop_id);
  perform 1 from public.cash_shifts s where s.id = v_old.shift_id for share;
  update public.expenses set voided_at = now(), voided_by = auth.uid() where id = p_id;
  perform private.audit('void', 'expense', p_id, v_old.shop_id, to_jsonb(v_old), jsonb_build_object('voided', true));
end $$;

drop function public.shift_report(uuid, date);
create function public.shift_report(p_shop_id uuid, p_date date)
returns table (id uuid, drawer_no integer, staff_name text, opened_at timestamptz, closed_at timestamptz,
               opening_cash_paisa bigint, counted_cash_paisa bigint, expected_cash_paisa bigint, difference_paisa bigint,
               expenses_paisa bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select s.id, s.drawer_no, p.display_name, s.opened_at, s.closed_at, s.opening_cash_paisa, s.counted_cash_paisa,
         coalesce(s.expected_cash_paisa, private.shift_expected(s.id)), s.counted_cash_paisa - s.expected_cash_paisa,
         case when s.closed_at is null then private.shift_expenses(s.id) else coalesce(s.expenses_paisa, 0) end
  from public.cash_shifts s left join public.profiles p on p.user_id = s.staff_id
  where s.shop_id = p_shop_id
    and (s.business_date = p_date or (s.closed_at is null and s.business_date < p_date))
  order by s.opened_at;
end $$;

-- QA B3: profit and loss of every shop the reader may see, or of one. Sales lines are the ones the
-- dashboard adds up. Expenses stay out for a shop whose own books are private; `private_shops` counts those.
create function public.shops_pnl(p_shop_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_shops uuid[];
  v_books uuid[];
  v_products uuid[];
  v_sales bigint; v_discounts bigint; v_cogs bigint;
  v_ret_sales bigint; v_ret_cost bigint; v_expenses bigint; v_vouchers bigint; v_gross bigint;
begin
  if not private.is_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  select coalesce(array_agg(s.id) filter (where private.can_read_shop(s.id)), '{}'),
         coalesce(array_agg(s.id) filter (where private.can_read_shop_private(s.id)), '{}')
    into v_shops, v_books
    from public.shops s where s.type <> 'depot' and (p_shop_id is null or s.id = p_shop_id);
  select coalesce(array_agg(p.id), '{}') into v_products from public.products p where private.can_see_product(p.owner_shop_id);

  select coalesce(sum(si.line_total_paisa), 0), coalesce(sum(si.discount_paisa), 0), coalesce(sum(si.qty::bigint * si.unit_cost_paisa), 0)
    into v_sales, v_discounts, v_cogs
    from public.sale_items si
   where si.business_date between p_from and p_to and si.shop_id = any (v_shops) and si.product_id = any (v_products);
  select coalesce(sum(ri.refund_paisa), 0), coalesce(sum(ri.qty::bigint * ri.unit_cost_paisa), 0)
    into v_ret_sales, v_ret_cost
    from public.customer_return_items ri join public.customer_returns r on r.id = ri.return_id
   where r.status = 'approved' and r.decided_business_date between p_from and p_to
     and r.shop_id = any (v_shops) and ri.product_id = any (v_products);
  select coalesce(sum(amount_paisa), 0) into v_expenses
    from public.expenses where voided_at is null and spent_on between p_from and p_to and shop_id = any (v_books);
  select coalesce(sum(amount_paisa), 0) into v_vouchers
    from public.sale_payments where method::text = 'voucher' and business_date between p_from and p_to and shop_id = any (v_books);

  v_gross := (v_sales - v_ret_sales) - (v_cogs - v_ret_cost);
  return jsonb_build_object(
    'sales_paisa', v_sales + v_discounts, 'discounts_paisa', v_discounts,
    'returns_paisa', v_ret_sales, 'net_sales_paisa', v_sales - v_ret_sales,
    'cogs_paisa', v_cogs - v_ret_cost, 'gross_profit_paisa', v_gross,
    'expenses_paisa', v_expenses, 'vouchers_paisa', v_vouchers, 'net_profit_paisa', v_gross - v_expenses - v_vouchers,
    'shops', cardinality(v_shops), 'private_shops', cardinality(v_shops) - cardinality(v_books));
end $$;

revoke execute on function public.save_expense(uuid, uuid, text, bigint, date, text, boolean), public.shift_report(uuid, date), public.shops_pnl(uuid, date, date) from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, bigint, date, text, boolean), public.shift_report(uuid, date), public.shops_pnl(uuid, date, date) to authenticated;
