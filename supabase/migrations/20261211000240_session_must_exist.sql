-- A deleted session ends access at the next screen, not when its token expires.
--
-- get_my_context is the app's gate (every signed-in screen calls it and goes
-- to /login on failure), so it now also requires the token's session to still
-- exist. Go-live deletes every depot admin session, the caller's too: any of
-- them could have been opened with the published demo password.

create or replace function public.get_my_context()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_depot public.shops;
begin
  select * into v_me from public.profiles where user_id = auth.uid();
  if v_me.user_id is null or not v_me.is_active then
    perform private.fail('NOT_PERMITTED', 'inactive user');
  end if;
  if not exists (select 1 from auth.sessions s where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) then
    perform private.fail('NOT_PERMITTED', 'session ended');
  end if;
  select * into v_shop from public.shops where id = v_me.shop_id;
  select * into v_depot from public.shops where type = 'depot';
  return jsonb_build_object(
    'user_id', v_me.user_id,
    'role', v_me.role,
    'display_name', v_me.display_name,
    'username', v_me.username,
    'has_approval_pin', v_me.approval_pin_hash is not null,
    'shop', jsonb_build_object(
      'id', v_shop.id, 'type', v_shop.type, 'name', v_shop.name, 'code', v_shop.code,
      'expires_at', v_shop.expires_at, 'is_active', v_shop.is_active,
      'status', private.shop_status(v_shop.id),
      'grace_days', (private.rule('expiry_grace_days', v_shop.id) #>> '{}')::int
    ),
    'depot', jsonb_build_object('id', v_depot.id, 'name', v_depot.name, 'phone', v_depot.phone, 'address', v_depot.address),
    'idle_lock_minutes', (private.rule('idle_lock_minutes', v_shop.id) #>> '{}')::int
  );
end $$;

create or replace function public.go_live()
returns jsonb language plpgsql security definer set search_path = ''
set statement_timeout = '120s' as $fn$
begin
  perform private.require_demo_admin();
  if exists (
    select 1 from auth.users u join public.profiles p on p.user_id = u.id
     where p.role = 'depot_admin' and u.encrypted_password = extensions.crypt('Admin@1234', u.encrypted_password)
  ) then
    perform private.fail('DEMO_PASSWORD_IN_USE');
  end if;
  perform private.demo_wipe();
  -- Refresh tokens hang off their session (on delete cascade).
  delete from auth.sessions s using public.profiles p where s.user_id = p.user_id and p.role = 'depot_admin';
  update public.profiles set approval_pin_hash = null where role = 'depot_admin';
  update public.business_rules set value = 'false', updated_at = now(), updated_by = auth.uid()
   where key = 'demo_mode' and shop_id is null;
  perform private.audit('go_live', 'demo', null, private.depot_id(), null, '{"demo_mode": false}');
  return public.demo_status();
end $fn$;
