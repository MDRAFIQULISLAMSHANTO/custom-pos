-- Local/test users. Admins sign in with email + password; staff with
-- shop code + username + PIN (synthetic email <username>@<shopcode>.pos.local).

create or replace function pg_temp.seed_user(p_id uuid, p_email text, p_password text)
returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text, jsonb_build_object('sub', p_id::text, 'email', p_email),
    'email', now(), now(), now());
$$;

select pg_temp.seed_user('00000000-0000-4000-a000-000000000001', 'admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000011', 'sonapur.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000012', 'rahim@sonapur.pos.local', '123456');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000013', 'karim@sonapur.pos.local', '234567');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000021', 'feni.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000022', 'jamal@feni.pos.local', '123456');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000023', 'kamal@feni.pos.local', '234567');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000031', 'kabirhat.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000032', 'nasir@kabirhat.pos.local', '123456');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000041', 'companiganj.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000042', 'babul@companiganj.pos.local', '123456');

-- Shops kept in the states that are otherwise hard to reach: grace, locked,
-- paused and closed for good. Only the depot admin can see these four, but
-- each keeps a working login so the shut-out screens can be opened too.
select pg_temp.seed_user('00000000-0000-4000-a000-000000000051', 'begumganj.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000052', 'shiuli@begumganj.pos.local', '123456');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000061', 'chatkhil.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000062', 'mizan@chatkhil.pos.local', '123456');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000071', 'senbag.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000072', 'shahin@senbag.pos.local', '123456');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000081', 'hatiya.admin@moonstar.test', 'Admin@1234');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000082', 'rupali@hatiya.pos.local', '123456');
