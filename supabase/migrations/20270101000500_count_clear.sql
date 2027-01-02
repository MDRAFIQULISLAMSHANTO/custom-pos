-- QA B8: an empty count box means "not counted". Clearing a typed number takes the line off the count.
create or replace function public.set_count_item(p_count_id uuid, p_product_id uuid, p_qty integer, p_add boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
  v_qty int;
begin
  select * into v_c from public.stock_counts where id = p_count_id for share;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'count');
  end if;
  perform private.require_count_admin(v_c.shop_id);
  if v_c.status <> 'open' then
    perform private.fail('COUNT_CLOSED');
  end if;
  perform private.product_for_shop(p_product_id, v_c.shop_id);
  if p_qty is null then
    delete from public.stock_count_items where count_id = p_count_id and product_id = p_product_id;
    return null;
  end if;
  insert into public.stock_count_items (count_id, product_id, counted_qty, created_by)
  values (p_count_id, p_product_id, greatest(p_qty, 0), auth.uid())
  on conflict (count_id, product_id) do update
    set counted_qty = greatest(case when p_add then coalesce(public.stock_count_items.counted_qty, 0) + p_qty else p_qty end, 0)
  returning counted_qty into v_qty;
  return v_qty;
end $$;
