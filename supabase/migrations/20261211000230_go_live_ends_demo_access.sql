-- Go-live also closes what the published demo credentials could have opened:
-- every depot admin session except the caller's (someone may have signed in
-- with Admin@1234 before it was changed), and the seeded approval PIN
-- (111111), which must be set again from Settings.

create or replace function public.go_live()
returns jsonb language plpgsql security definer set search_path = ''
set statement_timeout = '120s' as $fn$
declare
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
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
  delete from auth.sessions s
   using public.profiles p
   where s.user_id = p.user_id and p.role = 'depot_admin' and s.id is distinct from v_session;
  update public.profiles set approval_pin_hash = null where role = 'depot_admin';
  update public.business_rules set value = 'false', updated_at = now(), updated_by = auth.uid()
   where key = 'demo_mode' and shop_id is null;
  perform private.audit('go_live', 'demo', null, private.depot_id(), null, '{"demo_mode": false}');
  return public.demo_status();
end $fn$;
