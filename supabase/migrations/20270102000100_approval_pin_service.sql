-- The approval PIN is set only after the app has checked the person's own password.
-- That check is worth nothing if a browser can call the function that saves the PIN,
-- so the one that saves it is for the server alone.
create function public.svc_set_approval_pin(p_user_id uuid, p_pin text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user public.profiles;
begin
  select * into v_user from public.profiles where user_id = p_user_id;
  if v_user.user_id is null or not v_user.is_active or v_user.role = 'staff' then
    perform private.fail('NOT_PERMITTED');
  end if;
  if p_pin is null or p_pin !~ '^\d{6}$' then
    perform private.fail('INVALID_PIN');
  end if;
  update public.profiles set approval_pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf'))
  where user_id = p_user_id;
  -- Called with the service key, so there is no auth.uid(): the person is named here.
  insert into public.audit_log (actor, shop_id, action, entity, entity_id, created_by)
  values (p_user_id, v_user.shop_id, 'set_approval_pin', 'profile', p_user_id, p_user_id);
end $$;
revoke execute on function public.svc_set_approval_pin(uuid, text) from public, anon, authenticated;
grant execute on function public.svc_set_approval_pin(uuid, text) to service_role;
