-- Security fix for 20261218000200: a return could refund the part of a bill a
-- gift voucher paid, as cash or as store credit, turning the voucher into money.
-- An approved return now refunds at most what the bill took in money, less
-- earlier approved refunds on the same bill.

create or replace function public.decide_customer_return(p_return_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_r public.customer_returns;
  v_item public.customer_return_items;
  v_paid bigint;
begin
  select * into v_r from public.customer_returns where id = p_return_id for update;
  if v_r.id is null then
    perform private.fail('NOT_FOUND', 'return');
  end if;
  perform private.require_shop_admin(v_r.shop_id);
  if v_r.status <> 'pending' then
    perform private.fail('ALREADY_DECIDED');
  end if;

  if p_approve then
    -- Only money the bill took can come back, as cash or as credit: never the
    -- part a gift voucher paid. The sale row lock keeps two approvals in line.
    perform 1 from public.sales where id = v_r.sale_id for update;
    select s.total_paisa
      - coalesce((select sum(sp.amount_paisa) from public.sale_payments sp
                  where sp.sale_id = s.id and sp.method::text = 'voucher'), 0)
      - coalesce((select sum(r.refund_total_paisa) from public.customer_returns r
                  where r.sale_id = s.id and r.status = 'approved' and r.id <> v_r.id), 0)
    into v_paid from public.sales s where s.id = v_r.sale_id;
    v_paid := greatest(coalesce(v_paid, 0), 0);
    if v_r.refund_total_paisa > v_paid then
      perform private.fail('REFUND_EXCEEDS_PAID', 'max=' || v_paid);
    end if;
    for v_item in select * from public.customer_return_items where return_id = v_r.id order by id loop
      -- Back into the shop's returned bucket, then inspected straight away.
      perform private.move(v_r.shop_id, v_item.product_id, 'returned', v_item.qty, v_item.unit_cost_paisa,
        'customer_return', 'customer_returns', v_r.id);
      perform private.move(v_r.shop_id, v_item.product_id, 'returned', -v_item.qty, v_item.unit_cost_paisa,
        'return_inspect', 'customer_returns', v_r.id);
      perform private.move(v_r.shop_id, v_item.product_id,
        case when v_item.condition = 'good' then 'saleable' else 'damaged' end::public.stock_bucket,
        v_item.qty, v_item.unit_cost_paisa, 'return_inspect', 'customer_returns', v_r.id);
    end loop;
    if v_r.refund_method = 'due_reduction' and v_r.refund_total_paisa > 0 then
      insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, ref_id, note, created_by)
      values (v_r.shop_id, v_r.customer_id, 'return', -v_r.refund_total_paisa, 'customer_returns', v_r.id,
              'Return #' || v_r.return_no, auth.uid());
    end if;
  end if;

  update public.customer_returns set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decided_business_date = private.dhaka_date(), decision_note = p_note
  where id = v_r.id;
  perform private.audit(case when p_approve then 'approve' else 'reject' end, 'customer_return', v_r.id, v_r.shop_id,
    jsonb_build_object('status', 'pending'), jsonb_build_object('refund_total_paisa', v_r.refund_total_paisa, 'note', p_note));
end $$;

notify pgrst, 'reload schema';
