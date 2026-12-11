-- demo_mode is set only by go_live (and by svc_set_demo_mode in tests). The
-- rules screen must not be able to switch it back on after the business has
-- gone live, or the demo tools could wipe real data.

create or replace function public.set_business_rule(p_key text, p_shop_id uuid, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
begin
  if not private.is_depot_admin() or p_key = 'demo_mode' then
    perform private.fail('NOT_PERMITTED');
  end if;
  if not exists (select 1 from public.business_rules where key = p_key and shop_id is null) then
    perform private.fail('NOT_FOUND', 'rule');
  end if;
  select value into v_before from public.business_rules where key = p_key and shop_id is not distinct from p_shop_id;
  if p_value is null and p_shop_id is null then
    -- A global rule is never removed; clearing it stores JSON null (e.g. D1 'not set').
    update public.business_rules set value = 'null'::jsonb, updated_at = now(), updated_by = auth.uid()
    where key = p_key and shop_id is null;
  elsif p_value is null then
    delete from public.business_rules where key = p_key and shop_id = p_shop_id;
  else
    insert into public.business_rules (key, shop_id, value, created_by, updated_by)
    values (p_key, p_shop_id, p_value, auth.uid(), auth.uid())
    on conflict (key, shop_id) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end if;
  perform private.audit('set_rule', 'business_rule', null, p_shop_id,
    jsonb_build_object('key', p_key, 'value', v_before), jsonb_build_object('key', p_key, 'value', p_value));
end $$;
