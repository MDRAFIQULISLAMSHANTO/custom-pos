-- The demo world signs the depot admin in with a published password
-- (admin@moonstar.test / Admin@1234). That login is kept through go-live, since
-- it is the client's only way in, so go-live refuses until every depot admin
-- has changed it (Settings → Your password).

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
  update public.business_rules set value = 'false', updated_at = now(), updated_by = auth.uid()
   where key = 'demo_mode' and shop_id is null;
  perform private.audit('go_live', 'demo', null, private.depot_id(), null, '{"demo_mode": false}');
  return public.demo_status();
end $fn$;
