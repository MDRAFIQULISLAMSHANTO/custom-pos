-- QA B2, B8, B12, C5: cancel a sent invoice, "not counted" is not zero, one number per document
-- across the whole system, and goods from a return that the depot does not accept.

-- ---------------------------------------------------------------------------
-- Cancel a sent invoice
-- ---------------------------------------------------------------------------

alter table public.depot_invoices
  add column cancelled_at timestamptz,
  add column cancelled_by uuid,
  add column cancel_reason text,
  add column cancel_goods_at text check (cancel_goods_at in ('depot', 'on_way'));

create function public.cancel_depot_invoice(p_invoice_id uuid, p_goods_at text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.depot_invoices;
  v_item record;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  perform private.require_depot_admin();
  -- The same lock the shop's confirmation takes: whichever comes first decides.
  select * into v_inv from public.depot_invoices where id = p_invoice_id for update;
  if v_inv.id is null then
    perform private.fail('NOT_FOUND', 'invoice');
  end if;
  if v_inv.status = 'cancelled' then
    perform private.fail('INVOICE_CANCELLED');
  end if;
  if v_inv.status <> 'sent' then
    perform private.fail('ALREADY_RECEIVED');
  end if;
  if v_reason is null then
    perform private.fail('REASON_REQUIRED');
  end if;
  if p_goods_at is null or p_goods_at not in ('depot', 'on_way') then
    perform private.fail('INVALID_RESOLUTION');
  end if;
  perform private.lock_stock(v_inv.depot_shop_id, array(select product_id from public.depot_invoice_items where invoice_id = v_inv.id));
  -- Back at the cost it left with, so the depot's average cost is what it was.
  for v_item in select product_id, qty, unit_cost_paisa from public.depot_invoice_items where invoice_id = v_inv.id order by product_id loop
    perform private.move(v_inv.depot_shop_id, v_item.product_id, 'saleable', v_item.qty, v_item.unit_cost_paisa,
      'invoice_cancel', 'depot_invoices', v_inv.id);
  end loop;
  update public.depot_invoices
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason, cancel_goods_at = p_goods_at
   where id = v_inv.id;
  perform private.audit('cancel', 'depot_invoice', v_inv.id, v_inv.shop_id, jsonb_build_object('status', v_inv.status),
    jsonb_build_object('status', 'cancelled', 'reason', v_reason, 'goods_at', p_goods_at));
end $$;

create or replace function public.confirm_invoice_receipt(p_invoice_id uuid, p_items jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.depot_invoices;
  v_item public.depot_invoice_items;
  v_received int;
  v_received_total bigint := 0;
  v_short boolean := false;
begin
  select * into v_inv from public.depot_invoices where id = p_invoice_id for update;
  if v_inv.id is null then
    perform private.fail('NOT_FOUND', 'invoice');
  end if;
  perform private.require_shop_admin(v_inv.shop_id);
  if v_inv.status = 'cancelled' then
    perform private.fail('INVOICE_CANCELLED');
  end if;
  if v_inv.status <> 'sent' then
    perform private.fail('ALREADY_RECEIVED');
  end if;

  for v_item in select * from public.depot_invoice_items where invoice_id = v_inv.id order by id loop
    select (e ->> 'received_qty')::int into v_received
    from jsonb_array_elements(coalesce(p_items, '[]')) e
    where (e ->> 'item_id')::uuid = v_item.id;
    v_received := coalesce(v_received, v_item.qty);
    if v_received < 0 or v_received > v_item.qty then
      perform private.fail('INVALID_QTY');
    end if;
    update public.depot_invoice_items set received_qty = v_received where id = v_item.id;
    if v_received > 0 then
      perform private.move(v_inv.shop_id, v_item.product_id, 'saleable', v_received, v_item.unit_price_paisa,
        'invoice_receive', 'depot_invoices', v_inv.id);
    end if;
    if v_received < v_item.qty then
      v_short := true;
      insert into public.invoice_shortages (invoice_id, invoice_item_id, shop_id, product_id, qty, created_by)
      values (v_inv.id, v_item.id, v_inv.shop_id, v_item.product_id, v_item.qty - v_received, auth.uid());
    end if;
    v_received_total := v_received_total + v_received::bigint * v_item.unit_price_paisa;
  end loop;

  update public.depot_invoices
  set status = case when v_short then 'received_with_shortage' else 'received' end::public.invoice_status,
      received_total_paisa = v_received_total, received_at = now(), received_by = auth.uid()
  where id = v_inv.id;

  if v_inv.billing_mode = 'on_arrival' then
    perform private.ledger(v_inv.shop_id, 'invoice', v_received_total, 'depot_invoices', v_inv.id,
      'Invoice #' || v_inv.invoice_no);
  end if;

  perform private.audit('receive', 'depot_invoice', v_inv.id, v_inv.shop_id,
    jsonb_build_object('status', v_inv.status),
    jsonb_build_object('received_total_paisa', v_received_total, 'shortage', v_short, 'items', p_items));
  return jsonb_build_object('received_total_paisa', v_received_total, 'shortage', v_short);
end $$;

-- ---------------------------------------------------------------------------
-- Stock count: a product nobody counted stays "not counted" and is never changed
-- ---------------------------------------------------------------------------

alter table public.stock_count_items alter column counted_qty drop not null, alter column counted_qty drop default;

-- Lines that the old submit filled in with 0 for products nobody counted. Approved counts already
-- changed the stock, so they keep the figures they were approved with.
update public.stock_count_items i set counted_qty = null
  from public.stock_counts c
 where c.id = i.count_id and c.status in ('submitted', 'rejected')
   and i.counted_qty = 0 and i.created_at = c.submitted_at;

create or replace function public.submit_stock_count(p_count_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
begin
  select * into v_c from public.stock_counts where id = p_count_id for update;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'count');
  end if;
  perform private.require_count_admin(v_c.shop_id);
  if v_c.status <> 'open' then
    perform private.fail('COUNT_CLOSED');
  end if;
  if not exists (select 1 from public.stock_count_items where count_id = p_count_id) then
    perform private.fail('NO_ITEMS');
  end if;
  insert into public.stock_count_items (count_id, product_id, counted_qty, created_by)
  select p_count_id, b.product_id, null, auth.uid()
  from public.stock_balances b
  where b.shop_id = v_c.shop_id and b.saleable_qty <> 0
  on conflict (count_id, product_id) do nothing;
  update public.stock_count_items i
  set expected_qty = private.qty(v_c.shop_id, i.product_id),
      unit_cost_paisa = private.avg_cost(v_c.shop_id, i.product_id)
  where i.count_id = p_count_id;
  update public.stock_counts set status = 'submitted', submitted_at = now(), submitted_by = auth.uid() where id = p_count_id;
  perform private.audit('submit', 'stock_count', p_count_id, v_c.shop_id);
end $$;

create or replace function public.stock_count_report(p_count_id uuid)
returns table (product_id uuid, product_name text, received_qty integer, returned_qty integer, sold_qty integer,
               other_qty integer, expected_qty integer, counted_qty integer, missing_qty integer,
               unit_cost_paisa bigint, missing_value_paisa bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
begin
  select * into v_c from public.stock_counts where id = p_count_id;
  if v_c.id is null or not (private.is_admin() and private.can_read_shop(v_c.shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select i.product_id, p.name,
    coalesce(sum(m.qty) filter (where m.qty > 0 and m.type in ('opening_stock', 'invoice_receive', 'own_purchase', 'company_purchase', 'shortage_resolve')), 0)::int,
    coalesce(-sum(m.qty) filter (where m.type in ('shop_return_out')), 0)::int,
    coalesce(-sum(m.qty) filter (where m.type in ('sale', 'incentive', 'invoice_out', 'invoice_cancel')), 0)::int,
    coalesce(sum(m.qty) filter (where m.type not in ('opening_stock', 'invoice_receive', 'own_purchase', 'company_purchase',
                                                       'shortage_resolve', 'shop_return_out', 'sale', 'incentive', 'invoice_out', 'invoice_cancel')), 0)::int,
    coalesce(i.expected_qty, private.qty(v_c.shop_id, i.product_id)),
    i.counted_qty,
    (coalesce(i.expected_qty, private.qty(v_c.shop_id, i.product_id)) - i.counted_qty),
    coalesce(i.unit_cost_paisa, private.avg_cost(v_c.shop_id, i.product_id)),
    (coalesce(i.expected_qty, private.qty(v_c.shop_id, i.product_id)) - i.counted_qty)::bigint
      * coalesce(i.unit_cost_paisa, private.avg_cost(v_c.shop_id, i.product_id))
  from public.stock_count_items i
  join public.products p on p.id = i.product_id
  left join public.stock_movements m on m.shop_id = v_c.shop_id and m.product_id = i.product_id
    and m.bucket = 'saleable' and m.created_at >= v_c.period_from
    and m.created_at <= coalesce(v_c.submitted_at, now())
  where i.count_id = p_count_id
  group by i.id, i.product_id, p.name, i.expected_qty, i.counted_qty, i.unit_cost_paisa
  order by (i.counted_qty is null), abs(coalesce(i.expected_qty, 0) - i.counted_qty) desc, p.name;
end $$;

create or replace function public.decide_stock_count(p_count_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.stock_counts;
  v_item public.stock_count_items;
  v_delta int;
  v_reason text := nullif(trim(coalesce(p_note, '')), '');
begin
  select * into v_c from public.stock_counts where id = p_count_id for update;
  if v_c.id is null then
    perform private.fail('NOT_FOUND', 'count');
  end if;
  perform private.require_count_admin(v_c.shop_id);
  if v_c.status <> 'submitted' then
    perform private.fail('COUNT_NOT_SUBMITTED');
  end if;
  if v_reason is null then
    perform private.fail('REASON_REQUIRED');
  end if;
  if p_approve then
    perform private.lock_stock(v_c.shop_id, array(select product_id from public.stock_count_items where count_id = p_count_id and counted_qty is not null));
    for v_item in select * from public.stock_count_items where count_id = p_count_id and counted_qty is not null order by product_id loop
      v_delta := v_item.counted_qty - coalesce(v_item.expected_qty, 0);
      if v_delta > 0 then
        perform private.move(v_c.shop_id, v_item.product_id, 'saleable', v_delta,
          coalesce(v_item.unit_cost_paisa, private.avg_cost(v_c.shop_id, v_item.product_id)),
          'count_adjustment', 'stock_counts', v_c.id);
      elsif v_delta < 0 then
        perform private.take(v_c.shop_id, v_item.product_id, -v_delta, 'count_adjustment', 'stock_counts', v_c.id);
      end if;
    end loop;
  end if;
  update public.stock_counts set status = case when p_approve then 'approved' else 'rejected' end,
    decided_at = now(), decided_by = auth.uid(), note = v_reason
  where id = p_count_id;
  perform private.audit(case when p_approve then 'approve' else 'reject' end, 'stock_count', p_count_id, v_c.shop_id,
    null, jsonb_build_object('note', v_reason));
end $$;

-- ---------------------------------------------------------------------------
-- One number across all shops: RT-0063, SC-0019
-- ---------------------------------------------------------------------------

alter table public.shop_returns add column ref_no bigint;
alter table public.stock_counts add column ref_no bigint;
update public.shop_returns r set ref_no = x.n from (select id, row_number() over (order by created_at, id) as n from public.shop_returns) x where x.id = r.id;
update public.stock_counts c set ref_no = x.n from (select id, row_number() over (order by created_at, id) as n from public.stock_counts) x where x.id = c.id;
create sequence public.shop_returns_ref_no_seq owned by public.shop_returns.ref_no;
create sequence public.stock_counts_ref_no_seq owned by public.stock_counts.ref_no;
select setval('public.shop_returns_ref_no_seq', coalesce((select max(ref_no) from public.shop_returns), 0) + 1, false);
select setval('public.stock_counts_ref_no_seq', coalesce((select max(ref_no) from public.stock_counts), 0) + 1, false);
alter table public.shop_returns alter column ref_no set default nextval('public.shop_returns_ref_no_seq'), alter column ref_no set not null, add unique (ref_no);
alter table public.stock_counts alter column ref_no set default nextval('public.stock_counts_ref_no_seq'), alter column ref_no set not null, add unique (ref_no);
revoke all on sequence public.shop_returns_ref_no_seq, public.stock_counts_ref_no_seq from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Inspecting a return: units the depot does not accept, and damaged units without credit
-- ---------------------------------------------------------------------------

-- R2 stays the default: the shop is credited in full when it sends the goods, damaged included.
-- What the depot does not accept goes back to the shop, and its credit is taken back.
alter table public.shop_return_items add column rejected_qty integer;
alter table public.shop_returns add column damaged_credit boolean not null default true;

drop function public.inspect_return(uuid, jsonb);
create function public.inspect_return(p_return_id uuid, p_items jsonb default '[]', p_damaged_credit boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_depot uuid := private.depot_id();
  v_r public.shop_returns;
  v_item public.shop_return_items;
  v_restock int;
  v_damaged int;
  v_rejected int;
  v_cost bigint;
  v_back bigint := 0;
begin
  perform private.require_depot_admin();
  select * into v_r from public.shop_returns where id = p_return_id for update;
  if v_r.id is null then
    perform private.fail('NOT_FOUND', 'return');
  end if;
  if v_r.status <> 'pending' then
    perform private.fail('ALREADY_INSPECTED');
  end if;
  perform private.lock_stock(v_depot, array(select distinct product_id from public.shop_return_items where return_id = v_r.id));
  perform private.lock_stock(v_r.shop_id, array(select distinct product_id from public.shop_return_items where return_id = v_r.id));

  for v_item in select * from public.shop_return_items where return_id = v_r.id order by id loop
    v_restock := null;
    v_damaged := null;
    v_rejected := null;
    select (e ->> 'restock_qty')::int, (e ->> 'damaged_qty')::int, (e ->> 'rejected_qty')::int into v_restock, v_damaged, v_rejected
    from jsonb_array_elements(coalesce(p_items, '[]')) e where (e ->> 'item_id')::uuid = v_item.id;
    v_rejected := coalesce(v_rejected, 0);
    if v_restock is null and v_damaged is null then
      v_restock := case when v_item.condition = 'good' then v_item.qty - v_rejected else 0 end;
      v_damaged := v_item.qty - v_rejected - v_restock;
    end if;
    v_restock := coalesce(v_restock, v_item.qty - v_rejected - coalesce(v_damaged, 0));
    v_damaged := coalesce(v_damaged, v_item.qty - v_rejected - v_restock);
    if v_restock < 0 or v_damaged < 0 or v_rejected < 0 or v_restock + v_damaged + v_rejected <> v_item.qty then
      perform private.fail('INVALID_QTY');
    end if;
    v_cost := private.avg_cost(v_depot, v_item.product_id, 'returned');
    if v_restock + v_damaged > 0 then
      v_cost := private.take(v_depot, v_item.product_id, v_restock + v_damaged, 'return_inspect', 'shop_returns', v_r.id, 'returned');
    end if;
    if v_restock > 0 then
      perform private.move(v_depot, v_item.product_id, 'saleable', v_restock, v_cost, 'return_inspect', 'shop_returns', v_r.id);
    end if;
    if v_damaged > 0 then
      perform private.move(v_depot, v_item.product_id, 'damaged', v_damaged, v_cost, 'return_inspect', 'shop_returns', v_r.id);
    end if;
    if v_rejected > 0 then
      perform private.take(v_depot, v_item.product_id, v_rejected, 'shop_return_in', 'shop_returns', v_r.id, 'returned');
      perform private.move(v_r.shop_id, v_item.product_id, 'saleable', v_rejected, v_item.shop_unit_cost_paisa,
        'shop_return_out', 'shop_returns', v_r.id, 'Not accepted');
    end if;
    if v_item.credit_billing_mode = 'on_arrival' then
      v_back := v_back + v_item.unit_credit_paisa
        * (v_rejected + case when coalesce(p_damaged_credit, true) then 0 else v_damaged end);
    end if;
    update public.shop_return_items set restocked_qty = v_restock, damaged_qty = v_damaged, rejected_qty = v_rejected where id = v_item.id;
  end loop;

  perform private.ledger(v_r.shop_id, 'return', v_back, 'shop_returns', v_r.id, 'Return #' || v_r.return_no || ', not credited');
  update public.shop_returns set status = 'inspected', inspected_at = now(), inspected_by = auth.uid(),
    credit_total_paisa = credit_total_paisa - v_back, damaged_credit = coalesce(p_damaged_credit, true)
  where id = v_r.id;
  perform private.audit('inspect', 'shop_return', v_r.id, v_r.shop_id,
    jsonb_build_object('credit_total_paisa', v_r.credit_total_paisa),
    jsonb_build_object('credit_total_paisa', v_r.credit_total_paisa - v_back, 'damaged_credit', p_damaged_credit, 'items', p_items));
  return jsonb_build_object('credit_total_paisa', v_r.credit_total_paisa - v_back);
end $$;

revoke execute on function public.cancel_depot_invoice(uuid, text, text), public.inspect_return(uuid, jsonb, boolean) from public, anon;
grant execute on function public.cancel_depot_invoice(uuid, text, text), public.inspect_return(uuid, jsonb, boolean) to authenticated;
