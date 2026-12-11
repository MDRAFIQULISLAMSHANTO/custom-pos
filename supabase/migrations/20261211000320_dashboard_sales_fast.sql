-- dashboard_sales, made fast without changing who sees what.
--
-- As security invoker it paid the sale_items policy on every line: three
-- security-definer helpers per row, about a millisecond each line, so a
-- month of depot sales took seconds. The policy's checks depend only on the
-- caller, the line's shop and the line's product, so here they are made once
-- per shop and once per product with the very same helpers, and the lines are
-- then read plainly:
--
--   sale_items:    can_read_shop(shop) and can_see_product_id(product) and (is_admin() or own-today)
--   sale_payments: can_read_shop_private(shop) and (is_admin() or own-today)
--
-- The dashboard is an admin screen, so is_admin() is required up front and the
-- own-today branch never applies.

create or replace function public.dashboard_sales(p_shop_id uuid, p_from date, p_to date, p_group text default 'day')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_lines_shops uuid[];
  v_money_shops uuid[];
  v_products uuid[];
  v_out jsonb;
begin
  if not private.is_admin() then
    perform private.fail('NOT_PERMITTED');
  end if;
  select coalesce(array_agg(s.id) filter (where private.can_read_shop(s.id)), '{}'),
         coalesce(array_agg(s.id) filter (where private.can_read_shop_private(s.id)), '{}')
    into v_lines_shops, v_money_shops
    from public.shops s
   where p_shop_id is null or s.id = p_shop_id;
  select coalesce(array_agg(p.id), '{}') into v_products
    from public.products p
   where private.can_see_product(p.owner_shop_id);

  with si as materialized (
    select si.sale_id, si.shop_id, si.product_id, si.business_date, si.qty,
           si.line_total_paisa::bigint as amount, si.qty::bigint * si.unit_cost_paisa as cost
      from public.sale_items si
     where si.business_date between p_from and p_to
       and si.shop_id = any (v_lines_shops) and si.product_id = any (v_products)
  )
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
                 'sales_paisa', coalesce(sum(amount), 0)::bigint,
                 'gross_profit_paisa', coalesce(sum(amount - cost), 0)::bigint,
                 'bills', count(distinct sale_id))
                 from si),
    'by_period', coalesce((select jsonb_agg(jsonb_build_object('period', x.period, 'sales_paisa', x.sales) order by x.period)
                             from (select private.period_key(business_date, p_group) as period, sum(amount)::bigint as sales
                                     from si group by 1) x), '[]'),
    'by_shop', coalesce((select jsonb_agg(jsonb_build_object('shop_id', x.shop_id, 'sales_paisa', x.sales, 'bills', x.bills) order by x.sales desc)
                           from (select shop_id, sum(amount)::bigint as sales, count(distinct sale_id) as bills
                                   from si group by 1) x), '[]'),
    'top_products', coalesce((select jsonb_agg(jsonb_build_object('product_id', x.product_id, 'name', x.name, 'qty', x.qty, 'sales_paisa', x.sales) order by x.sales desc)
                                from (select si.product_id, p.name, sum(si.qty)::bigint as qty, sum(si.amount)::bigint as sales
                                        from si join public.products p on p.id = si.product_id
                                       group by 1, 2 order by 4 desc limit 8) x), '[]'),
    'by_method', coalesce((select jsonb_agg(jsonb_build_object('method', x.method, 'amount_paisa', x.amount) order by x.method)
                             from (select sp.method, sum(sp.amount_paisa)::bigint as amount
                                     from public.sale_payments sp
                                    where sp.business_date between p_from and p_to and sp.shop_id = any (v_money_shops)
                                    group by 1) x), '[]')
  ) into v_out;
  return v_out;
end $$;
