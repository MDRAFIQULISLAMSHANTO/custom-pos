-- Service-role helpers so tests cover every table, including tables added later.

create function public.svc_shop_scoped_tables()
returns table (table_name text, column_name text)
language sql stable security definer set search_path = '' as $$
  select c.table_name::text, c.column_name::text
  from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
  where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
    and c.column_name in ('shop_id', 'owner_shop_id')
  union
  select 'shops', 'id'
  order by 1
$$;
revoke execute on function public.svc_shop_scoped_tables from authenticated;

create function public.svc_tables_without_rls()
returns table (table_name text)
language sql stable security definer set search_path = '' as $$
  select c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind = 'r' and not c.relrowsecurity
  order by 1
$$;
revoke execute on function public.svc_tables_without_rls from authenticated;
