-- A write against a paused shop said SHOP_EXPIRED, which is the same untruth
-- the locked screen used to tell: the subscription has not expired, the depot
-- stopped the shop. The depot admin is the one who sees this, and telling them
-- to renew a subscription they already paused sends them the wrong way.
create or replace function private.assert_can_write(p_shop_id uuid)
returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_status text;
begin
  select * into v_me from public.profiles where user_id = auth.uid();
  if v_me.user_id is null or not v_me.is_active then
    perform private.fail('NOT_PERMITTED', 'inactive user');
  end if;
  select * into v_shop from public.shops where id = p_shop_id;
  if v_shop.id is null then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if v_me.role <> 'depot_admin' and v_me.shop_id <> p_shop_id then
    perform private.fail('NOT_PERMITTED', 'other shop');
  end if;
  if not v_shop.is_active then
    perform private.fail('SHOP_INACTIVE');
  end if;
  v_status := private.shop_status(p_shop_id);
  if v_status = 'paused' then
    perform private.fail('SHOP_PAUSED');
  end if;
  if v_status <> 'active' then
    perform private.fail('SHOP_EXPIRED', coalesce(v_shop.expires_at::text, ''));
  end if;
  return v_me;
end $$;
