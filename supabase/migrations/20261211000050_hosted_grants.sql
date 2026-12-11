-- Table privileges for the API roles, stated explicitly.
--
-- The local Supabase stack grants every public table to anon, authenticated and
-- service_role by default, and the app was built against that. Newer hosted
-- projects grant only Dxtm (no select, insert, update), so every signed-in read
-- failed with "permission denied" and screens showed empty lists.
--
-- RLS stays the access boundary (CLAUDE.md rule 4): every public table has RLS
-- enabled and stock_balances is security_invoker, so a grant here lets a role
-- reach a table, and the policies decide which rows. anon gets nothing: no
-- screen reads data before sign-in.

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
