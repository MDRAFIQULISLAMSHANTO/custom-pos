-- The demo world: the depot's catalogue, eight sub-dealer shops in every state
-- the app can be in, their logins, and a month of trading. It lives in
-- private.demo_seed() (migration 20261211000200_demo_data.sql) so the depot
-- admin can load, remove and reset it from Settings while demo_mode is on.
select private.demo_seed();
