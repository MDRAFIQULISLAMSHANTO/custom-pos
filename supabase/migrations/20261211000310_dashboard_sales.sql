-- Everything the dashboard draws from the counter's sales, in one read of
-- sale_items: totals, sales per day or month, per shop, and the top products.
-- Asking four report functions for the same rows paid the RLS check on every
-- sale line four times over, which is what made the depot dashboard slow.
-- Security invoker: RLS still decides which lines the caller sees.

create function public.dashboard_sales(p_shop_id uuid, p_from date, p_to date, p_group text default 'day')
returns jsonb language sql stable security invoker set search_path = '' as $$
  with si as materialized (
    select si.sale_id, si.shop_id, si.product_id, si.business_date, si.qty,
           si.line_total_paisa::bigint as amount, si.qty::bigint * si.unit_cost_paisa as cost
      from public.sale_items si
     where si.business_date between p_from and p_to and (p_shop_id is null or si.shop_id = p_shop_id)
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
                                       group by 1, 2 order by 4 desc limit 8) x), '[]')
  )
$$;

revoke execute on function public.dashboard_sales(uuid, date, date, text) from public, anon;
grant execute on function public.dashboard_sales(uuid, date, date, text) to authenticated, service_role;
