-- Fix for 20261219000400: promo_usage added up a campaign's discount only over
-- the shops whose sales the caller can read in full, so the depot saw its own
-- campaign used at an own-business shop with ৳0 given. What a campaign gave
-- away is the owner's figure: the owner side sees the whole of it; a shop admin
-- looking at a depot campaign sees their own shop's part. No bill detail is shown.

create or replace function public.promo_usage()
returns table (campaign_id uuid, uses bigint, discount_paisa bigint)
language sql stable security definer set search_path = '' as $$
  select c.id,
    (select count(*) from public.sales s where s.promo_campaign_id = c.id),
    (select coalesce(sum(s.discount_paisa), 0)::bigint from public.sales s
      where s.promo_campaign_id = c.id
        and (private.can_read_shop_private(c.owner_shop_id) or s.shop_id = private.my_shop_id()))
  from public.promo_campaigns c
  where private.can_read_promo(c.id)
$$;

notify pgrst, 'reload schema';
