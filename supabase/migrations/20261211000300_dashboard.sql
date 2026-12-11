-- The dashboard's payment mix: a null shop now means every shop the caller can
-- read. The function is security invoker, so RLS decides what "every" is: the
-- depot sees all shops, a shop admin still sees only their own.

create or replace function public.report_payments(p_shop_id uuid, p_from date, p_to date)
returns table (method public.sale_payment_method, amount_paisa bigint, count bigint)
language sql stable security invoker set search_path = '' as $$
  select sp.method, sum(sp.amount_paisa)::bigint, count(*)
  from public.sale_payments sp
  where (p_shop_id is null or sp.shop_id = p_shop_id) and sp.business_date between p_from and p_to
  group by 1 order by 1
$$;
