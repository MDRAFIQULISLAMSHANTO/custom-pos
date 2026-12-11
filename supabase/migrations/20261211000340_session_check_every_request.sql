-- Every API request refuses a session that has been ended, not only
-- get_my_context.
--
-- A Supabase access token is a signed JWT that stays valid until it expires
-- (an hour by default) even after its session row is deleted: by go-live, by
-- a password change that signs out other devices, or by signing out. Until
-- now only get_my_context checked the session, so such a token could still
-- read and call RPCs directly against the API. PostgREST runs this function
-- before every request (pgrst.db_pre_request), as the request's own role, so
-- a token whose session is gone is refused everywhere at once.
--
-- Tokens without a session_id (anon, service role) pass: they have no session
-- to end. It lives in public, not private, because anon requests run it too
-- and anon has no usage on the private schema; called directly it only
-- checks the caller's own session and returns nothing.

create or replace function public.check_request_session()
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_session uuid := nullif(v_claims ->> 'session_id', '')::uuid;
begin
  if v_session is not null
     and v_claims ->> 'role' = 'authenticated'
     and not exists (select 1 from auth.sessions s where s.id = v_session) then
    perform private.fail('NOT_PERMITTED', 'session ended');
  end if;
end $$;

revoke all on function public.check_request_session() from public;
grant execute on function public.check_request_session() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.check_request_session';
notify pgrst, 'reload config';
