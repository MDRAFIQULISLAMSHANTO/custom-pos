-- Missing units on a short delivery: found and sent again, lost, back to depot stock, or still being checked.
-- Part of a shortage can be settled: the settled part becomes its own row, the rest stays open.

alter table public.invoice_shortages drop constraint invoice_shortages_resolution_check;
alter table public.invoice_shortages
  add constraint invoice_shortages_resolution_check check (resolution in ('restock', 'write_off', 'resend')),
  add column resolution_reason text check (resolution_reason in ('lost_on_way', 'broken_on_way')),
  -- No foreign key: a second link to depot_invoices would make every API read that joins the two ambiguous.
  add column resend_invoice_id uuid,
  add column checking_reason text check (checking_reason in ('waiting_driver', 'shop_recount', 'disagree')),
  add column checking_owner text check (checking_owner in ('depot', 'shop')),
  add column checking_at timestamptz,
  add constraint invoice_shortages_checking_both check ((checking_reason is null) = (checking_owner is null));

alter table public.depot_invoices add column source_invoice_id uuid references public.depot_invoices (id);

create function private.open_shortage(p_shortage_id uuid)
returns public.invoice_shortages language plpgsql security definer set search_path = '' as $$
declare
  v_s public.invoice_shortages;
begin
  perform private.require_depot_admin();
  select * into v_s from public.invoice_shortages where id = p_shortage_id for update;
  if v_s.id is null then
    perform private.fail('NOT_FOUND', 'shortage');
  end if;
  if v_s.resolution is not null then
    perform private.fail('ALREADY_RESOLVED');
  end if;
  return v_s;
end $$;

-- p_outcome: 'resend' (found, send again) | 'write_off' (lost) | 'restock' (back to depot stock)
create function public.settle_shortage(p_shortage_id uuid, p_outcome text, p_qty integer, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_s public.invoice_shortages;
  v_item public.depot_invoice_items;
  v_inv public.depot_invoices;
  v_depot uuid := private.depot_id();
  v_settled uuid;
  v_new uuid;
  v_no bigint;
begin
  v_s := private.open_shortage(p_shortage_id);
  if p_outcome is null or p_outcome not in ('resend', 'write_off', 'restock') then
    perform private.fail('INVALID_RESOLUTION');
  end if;
  if p_qty is null or p_qty <= 0 or p_qty > v_s.qty then
    perform private.fail('INVALID_QTY', 'missing=' || v_s.qty);
  end if;
  if p_outcome = 'write_off' and (p_reason is null or p_reason not in ('lost_on_way', 'broken_on_way')) then
    perform private.fail('REASON_REQUIRED');
  end if;
  select * into v_item from public.depot_invoice_items where id = v_s.invoice_item_id;
  select * into v_inv from public.depot_invoices where id = v_s.invoice_id;

  if p_qty = v_s.qty then
    v_settled := v_s.id;
  else
    update public.invoice_shortages set qty = qty - p_qty where id = v_s.id;
    insert into public.invoice_shortages (invoice_id, invoice_item_id, shop_id, product_id, qty, note, created_at, created_by)
    values (v_s.invoice_id, v_s.invoice_item_id, v_s.shop_id, v_s.product_id, p_qty, v_s.note, v_s.created_at, v_s.created_by)
    returning id into v_settled;
  end if;

  if p_outcome in ('restock', 'resend') then
    perform private.lock_stock(v_depot, array[v_s.product_id]);
    perform private.move(v_depot, v_s.product_id, 'saleable', p_qty, v_item.unit_cost_paisa,
      'shortage_resolve', 'invoice_shortages', v_settled);
  end if;

  if p_outcome = 'resend' then
    if not exists (select 1 from public.shops where id = v_s.shop_id and is_active) then
      perform private.fail('SHOP_INACTIVE');
    end if;
    -- The same goods at the same price and cost: they come back and leave again.
    v_no := private.next_no(v_depot, 'invoice');
    insert into public.depot_invoices (invoice_no, depot_shop_id, shop_id, billing_mode, source_invoice_id, total_paisa, created_by)
    values (v_no, v_depot, v_s.shop_id, v_inv.billing_mode, v_inv.id, p_qty::bigint * v_item.unit_price_paisa, auth.uid())
    returning id into v_new;
    insert into public.depot_invoice_items (invoice_id, product_id, qty, unit_price_paisa, unit_cost_paisa, line_total_paisa, created_by)
    values (v_new, v_s.product_id, p_qty, v_item.unit_price_paisa, v_item.unit_cost_paisa,
            p_qty::bigint * v_item.unit_price_paisa, auth.uid());
    perform private.move(v_depot, v_s.product_id, 'saleable', -p_qty, v_item.unit_cost_paisa,
      'invoice_out', 'depot_invoices', v_new);
    perform private.audit('create', 'depot_invoice', v_new, v_s.shop_id, null,
      jsonb_build_object('invoice_no', v_no, 'source_invoice_id', v_inv.id, 'qty', p_qty));
  end if;

  update public.invoice_shortages
  set resolution = p_outcome, resolution_reason = case when p_outcome = 'write_off' then p_reason end,
      resend_invoice_id = v_new, resolved_at = now(), resolved_by = auth.uid(),
      checking_reason = null, checking_owner = null, checking_at = null
  where id = v_settled;
  perform private.audit('resolve', 'invoice_shortage', v_settled, v_s.shop_id,
    jsonb_build_object('missing', v_s.qty),
    jsonb_build_object('resolution', p_outcome, 'qty', p_qty, 'reason', p_reason, 'missing', v_s.qty - p_qty, 'resend_invoice_id', v_new));
  return jsonb_build_object('remaining', v_s.qty - p_qty, 'invoice_id', v_new, 'invoice_no', v_no);
end $$;

create function public.mark_shortage_checking(p_shortage_id uuid, p_reason text, p_owner text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.invoice_shortages;
begin
  v_s := private.open_shortage(p_shortage_id);
  if p_reason is null or p_reason not in ('waiting_driver', 'shop_recount', 'disagree')
     or p_owner is null or p_owner not in ('depot', 'shop') then
    perform private.fail('REASON_REQUIRED');
  end if;
  update public.invoice_shortages set checking_reason = p_reason, checking_owner = p_owner, checking_at = now() where id = v_s.id;
  perform private.audit('checking', 'invoice_shortage', v_s.id, v_s.shop_id,
    jsonb_build_object('reason', v_s.checking_reason, 'owner', v_s.checking_owner),
    jsonb_build_object('reason', p_reason, 'owner', p_owner));
end $$;

revoke execute on function private.open_shortage(uuid) from public, anon, authenticated;
revoke execute on function
  public.settle_shortage(uuid, text, integer, text), public.mark_shortage_checking(uuid, text, text) from public, anon;
grant execute on function
  public.settle_shortage(uuid, text, integer, text), public.mark_shortage_checking(uuid, text, text) to authenticated;
