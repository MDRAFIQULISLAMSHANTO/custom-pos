-- A price update by CSV used to clear the product's company and category, switch a
-- stopped product on again, and add goods without a barcode a second time. Now the
-- import changes only what the file says:
--   * a product is found by its barcode, or by its exact name when it has none;
--   * optional columns `category` and `company` set them by name (any case); left out
--     or blank, the product keeps its own;
--   * a stopped product stays stopped;
--   * a barcode a spreadsheet rounded (8.901E+12) is refused instead of saved.

create function private.import_match(p_owner uuid, p_row jsonb)
returns public.products language sql stable security definer set search_path = '' as $$
  select p.* from public.products p
   where p.owner_shop_id = p_owner
     and case when nullif(trim(p_row ->> 'barcode'), '') is not null
              then p.barcode = trim(p_row ->> 'barcode')
              else p.barcode is null and lower(p.name) = lower(trim(p_row ->> 'name')) end
   order by p.is_active desc, p.created_at
   limit 1
$$;
revoke execute on function private.import_match(uuid, jsonb) from public, anon, authenticated;

create or replace function public.import_products(p_owner_shop_id uuid, p_rows jsonb, p_dry_run boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_owner public.shops;
  v_row jsonb;
  v_i int := 0;
  v_results jsonb := '[]';
  v_errors int := 0;
  v_existing public.products;
  v_id uuid;
  v_msg text;
  v_category text;
  v_company text;
begin
  select * into v_owner from public.shops where id = p_owner_shop_id;
  v_me := private.assert_can_write(p_owner_shop_id);
  if not ((v_owner.type = 'depot' and v_me.role = 'depot_admin') or (v_owner.type = 'own_business' and v_me.role = 'shop_admin')) then
    perform private.fail('NOT_PERMITTED');
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_msg := null;
    v_category := nullif(lower(trim(v_row ->> 'category')), '');
    v_company := nullif(lower(trim(v_row ->> 'company')), '');
    if coalesce(trim(v_row ->> 'name'), '') = '' then
      v_msg := 'MISSING_NAME';
    elsif coalesce(v_row ->> 'purchase_price_paisa', '') !~ '^\d+$'
       or coalesce(v_row ->> 'wholesale_price_paisa', '') !~ '^\d+$'
       or coalesce(v_row ->> 'retail_price_paisa', '') !~ '^\d+$' then
      v_msg := 'INVALID_AMOUNT';
    elsif coalesce(v_row ->> 'opening_qty', '0') !~ '^\d+$' then
      v_msg := 'INVALID_QTY';
    elsif coalesce(v_row ->> 'reorder_level', '') !~ '^\d*$' then
      v_msg := 'INVALID_QTY';
    elsif v_row ->> 'barcode' ~* '^\s*\d+([.,]\d+)?e\+?\d+\s*$' then
      v_msg := 'ROUNDED_BARCODE';
    elsif nullif(trim(v_row ->> 'barcode'), '') is not null
      and (select count(*) from jsonb_array_elements(p_rows) r where trim(r ->> 'barcode') = trim(v_row ->> 'barcode')) > 1 then
      v_msg := 'DUPLICATE_BARCODE';
    elsif v_category is not null and not exists (select 1 from public.categories where lower(name) = v_category) then
      v_msg := 'UNKNOWN_CATEGORY';
    elsif v_company is not null and not exists (select 1 from public.companies where lower(name) = v_company) then
      v_msg := 'UNKNOWN_COMPANY';
    end if;

    v_existing := private.import_match(p_owner_shop_id, v_row);

    if v_msg is not null then
      v_errors := v_errors + 1;
    end if;
    v_results := v_results || jsonb_build_object('row', v_i, 'error', v_msg, 'name', trim(v_row ->> 'name'),
      'action', case when v_existing.id is null then 'create' else 'update' end);
  end loop;

  if p_dry_run or v_errors > 0 then
    return jsonb_build_object('ok', v_errors = 0, 'applied', false, 'rows', v_results);
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_existing := private.import_match(p_owner_shop_id, v_row);
    v_category := nullif(lower(trim(v_row ->> 'category')), '');
    v_company := nullif(lower(trim(v_row ->> 'company')), '');
    v_id := public.upsert_product(v_existing.id, p_owner_shop_id, v_row ->> 'name', v_row ->> 'barcode',
      v_row ->> 'unit', (v_row ->> 'purchase_price_paisa')::bigint, (v_row ->> 'wholesale_price_paisa')::bigint,
      (v_row ->> 'retail_price_paisa')::bigint, nullif(v_row ->> 'reorder_level', '')::int,
      coalesce(v_existing.is_active, true),
      case when v_company is null then v_existing.company_id
           else (select id from public.companies where lower(name) = v_company limit 1) end,
      case when v_category is null then v_existing.category_id
           else (select id from public.categories where lower(name) = v_category limit 1) end);
    if coalesce((v_row ->> 'opening_qty')::int, 0) > 0 then
      perform private.move(p_owner_shop_id, v_id, 'saleable', (v_row ->> 'opening_qty')::int,
        (v_row ->> 'purchase_price_paisa')::bigint, 'opening_stock', 'import', null);
    end if;
  end loop;
  perform private.audit('import', 'product', null, p_owner_shop_id, null,
    jsonb_build_object('rows', jsonb_array_length(p_rows)));
  return jsonb_build_object('ok', true, 'applied', true, 'rows', v_results);
end $$;
