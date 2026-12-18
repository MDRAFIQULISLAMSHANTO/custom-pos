-- Security fix for 20261218000200: checkout locked and read a customer before
-- checking the caller may sell for that shop, and a replayed bill (same
-- client_ref) returned the balance of whatever customer id was sent. Now the
-- counter is authorised first and the customer must belong to the shop. The
-- create_sale idempotency lookup is scoped to the shop as well.

create or replace function public.create_sale(
  p_shop_id uuid, p_customer_id uuid, p_price_type public.price_type, p_approval_id uuid,
  p_items jsonb, p_payments jsonb, p_client_ref uuid default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_existing public.sales;
  v_customer public.customers;
  v_approval public.price_approvals;
  v_voucher public.vouchers;
  v_id uuid := gen_random_uuid();
  v_bill bigint;
  v_date date := private.dhaka_date();
  v_line record;
  v_product public.products;
  v_unit bigint;
  v_cost bigint;
  v_total bigint := 0;
  v_qty int := 0;
  v_pay record;
  v_paid bigint := 0;
  v_due bigint := 0;
  v_credit bigint := 0;
  v_change bigint := 0;
  v_current_due bigint;
  v_reference text;
begin
  v_me := private.require_counter(p_shop_id);

  if p_client_ref is not null then
    select * into v_existing from public.sales where client_ref = p_client_ref and shop_id = p_shop_id;
    if v_existing.id is not null then
      return jsonb_build_object('id', v_existing.id, 'bill_no', v_existing.bill_no,
        'total_paisa', v_existing.total_paisa, 'duplicate', true);
    end if;
  end if;

  if p_customer_id is not null then
    select * into v_customer from public.customers where id = p_customer_id and shop_id = p_shop_id and is_active;
    if v_customer.id is null then
      perform private.fail('NOT_FOUND', 'customer');
    end if;
  end if;

  if p_price_type = 'wholesale' then
    select * into v_approval from public.price_approvals
    where id = p_approval_id and shop_id = p_shop_id and used_at is null and expires_at > now()
    for update;
    if v_approval.id is null then
      perform private.fail('APPROVAL_REQUIRED');
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e
             where coalesce((e ->> 'qty')::numeric, 0) <= 0 or (e ->> 'qty')::numeric <> trunc((e ->> 'qty')::numeric)) then
    perform private.fail('INVALID_QTY');
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e where coalesce((e ->> 'is_incentive')::boolean, false))
     and private.rule_text('incentive_mode', p_shop_id) <> 'free_item' then
    perform private.fail('NOT_PERMITTED', 'incentives');
  end if;

  perform private.lock_stock(p_shop_id, array(select distinct (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e));

  -- Check the whole cart first so the error names the first short product.
  for v_line in
    select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::int)::int as qty
    from jsonb_array_elements(p_items) e group by 1 order by 1
  loop
    v_product := private.product_for_shop(v_line.product_id, p_shop_id);
    if not v_product.is_active then
      perform private.fail('NOT_FOUND', 'product ' || v_line.product_id);
    end if;
    if private.qty(p_shop_id, v_line.product_id) < v_line.qty then
      perform private.fail('INSUFFICIENT_STOCK',
        'available=' || private.qty(p_shop_id, v_line.product_id) || ' product=' || v_line.product_id);
    end if;
  end loop;

  v_bill := private.next_no(p_shop_id, 'bill');

  insert into public.sales (id, shop_id, bill_no, business_date, staff_id, customer_id, price_type, approval_id,
    approved_by, total_paisa, items_qty, client_ref, note, created_by)
  values (v_id, p_shop_id, v_bill, v_date, v_me.user_id, p_customer_id, p_price_type, v_approval.id,
    v_approval.approved_by, 0, 0, p_client_ref, p_note, v_me.user_id);

  for v_line in
    select (e ->> 'product_id')::uuid as product_id, coalesce((e ->> 'is_incentive')::boolean, false) as is_incentive,
           sum((e ->> 'qty')::int)::int as qty
    from jsonb_array_elements(p_items) e group by 1, 2 order by 1, 2
  loop
    select * into v_product from public.products where id = v_line.product_id;
    v_unit := case when v_line.is_incentive then 0
                   when p_price_type = 'wholesale' then v_product.wholesale_price_paisa
                   else v_product.retail_price_paisa end;
    v_cost := private.take(p_shop_id, v_line.product_id, v_line.qty,
      case when v_line.is_incentive then 'incentive' else 'sale' end::public.movement_type, 'sales', v_id);
    insert into public.sale_items (sale_id, shop_id, business_date, staff_id, product_id, product_name, qty,
      unit_price_paisa, unit_cost_paisa, line_total_paisa, is_incentive, created_by)
    values (v_id, p_shop_id, v_date, v_me.user_id, v_line.product_id, v_product.name, v_line.qty,
      v_unit, v_cost, v_unit * v_line.qty, v_line.is_incentive, v_me.user_id);
    v_total := v_total + v_unit * v_line.qty;
    v_qty := v_qty + v_line.qty;
  end loop;

  -- Payments must cover the bill exactly; only cash may be over-tendered (change).
  if p_payments is null or jsonb_typeof(p_payments) <> 'array' then
    p_payments := '[]';
  end if;
  if (select count(*) from jsonb_array_elements(p_payments) e) <>
     (select count(distinct e ->> 'method') from jsonb_array_elements(p_payments) e) then
    perform private.fail('DUPLICATE_METHOD');
  end if;
  for v_pay in
    select e ->> 'method' as method, (e ->> 'amount_paisa')::numeric as amount,
           (e ->> 'cash_received_paisa')::numeric as received, nullif(trim(e ->> 'reference'), '') as reference
    from jsonb_array_elements(p_payments) e
  loop
    if v_pay.method is null
       or v_pay.method not in ('cash', 'bkash', 'nagad', 'rocket', 'card_bank', 'due', 'credit', 'voucher') then
      perform private.fail('INVALID_METHOD');
    end if;
    if v_pay.amount is null or v_pay.amount <= 0 or v_pay.amount <> trunc(v_pay.amount) then
      perform private.fail('INVALID_AMOUNT');
    end if;
    v_reference := v_pay.reference;
    if v_pay.method = 'cash' then
      if v_pay.received is not null and (v_pay.received < v_pay.amount or v_pay.received <> trunc(v_pay.received)) then
        perform private.fail('CASH_SHORT');
      end if;
      v_change := coalesce(v_pay.received, v_pay.amount)::bigint - v_pay.amount::bigint;
    elsif v_pay.method = 'due' then
      v_due := v_pay.amount::bigint;
    elsif v_pay.method = 'credit' then
      v_credit := v_pay.amount::bigint;
    elsif v_pay.method = 'voucher' then
      -- One use: the whole voucher is spent, even on a smaller bill.
      v_voucher := private.voucher_for(p_shop_id, v_pay.reference, true);
      if v_pay.amount > v_voucher.amount_paisa then
        perform private.fail('VOUCHER_AMOUNT', 'value=' || v_voucher.amount_paisa);
      end if;
      update public.vouchers set status = 'redeemed', redeemed_sale_id = v_id, redeemed_at = now(), redeemed_by = v_me.user_id
      where id = v_voucher.id;
      v_reference := v_voucher.code;
    end if;
    insert into public.sale_payments (sale_id, shop_id, staff_id, business_date, method, amount_paisa,
      cash_received_paisa, change_paisa, reference, created_by)
    values (v_id, p_shop_id, v_me.user_id, v_date, v_pay.method::public.sale_payment_method, v_pay.amount::bigint,
      case when v_pay.method = 'cash' then coalesce(v_pay.received, v_pay.amount)::bigint end,
      case when v_pay.method = 'cash' then v_change end, v_reference, v_me.user_id);
    v_paid := v_paid + v_pay.amount::bigint;
  end loop;

  if v_paid <> v_total then
    perform private.fail('PAYMENT_MISMATCH', 'expected=' || v_total || ' got=' || v_paid);
  end if;

  if v_due > 0 or v_credit > 0 then
    if v_customer.id is null then
      if v_due > 0 then
        perform private.fail('FLYING_CUSTOMER_NO_DUE');
      end if;
      perform private.fail('CUSTOMER_REQUIRED');
    end if;
    perform 1 from public.customers where id = v_customer.id for update;
    v_current_due := private.customer_due(v_customer.id);
    if v_credit > greatest(-v_current_due, 0) then
      perform private.fail('INSUFFICIENT_CREDIT', 'available=' || greatest(-v_current_due, 0));
    end if;
    if v_due > 0 and v_customer.due_limit_paisa is not null
       and v_current_due + v_credit + v_due > v_customer.due_limit_paisa then
      perform private.fail('DUE_LIMIT_EXCEEDED',
        'available=' || greatest(v_customer.due_limit_paisa - (v_current_due + v_credit), 0));
    end if;
    if v_credit > 0 then
      insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, ref_id, note, created_by)
      values (p_shop_id, v_customer.id, 'sale_due', v_credit, 'sales', v_id, 'Bill #' || v_bill || ' · credit', v_me.user_id);
    end if;
    if v_due > 0 then
      insert into public.customer_ledger_entries (shop_id, customer_id, type, amount_paisa, ref_table, ref_id, note, created_by)
      values (p_shop_id, v_customer.id, 'sale_due', v_due, 'sales', v_id, 'Bill #' || v_bill, v_me.user_id);
    end if;
  end if;

  update public.sales set total_paisa = v_total, items_qty = v_qty where id = v_id;
  if v_approval.id is not null then
    update public.price_approvals set used_at = now(), sale_id = v_id where id = v_approval.id;
  end if;

  perform private.audit('create', 'sale', v_id, p_shop_id, null, jsonb_build_object(
    'bill_no', v_bill, 'total_paisa', v_total, 'price_type', p_price_type, 'approved_by', v_approval.approved_by,
    'customer_id', p_customer_id, 'items', p_items, 'payments', p_payments));

  return jsonb_build_object('id', v_id, 'bill_no', v_bill, 'total_paisa', v_total, 'change_paisa', v_change,
    'duplicate', false);
end $$;

create or replace function public.checkout(
  p_shop_id uuid, p_customer_id uuid, p_price_type public.price_type, p_approval_id uuid,
  p_items jsonb, p_payments jsonb, p_account_payment jsonb default null,
  p_client_ref uuid default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_amount numeric := coalesce((p_account_payment ->> 'amount_paisa')::numeric, 0);
  v_method text := p_account_payment ->> 'method';
  v_before bigint;
  v_sale jsonb;
  v_pay jsonb;
begin
  perform private.require_counter(p_shop_id);
  if v_amount < 0 or v_amount <> trunc(v_amount) then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if v_amount > 0 then
    if v_method is null or v_method not in ('cash', 'bkash', 'nagad', 'rocket', 'card_bank') then
      perform private.fail('INVALID_METHOD');
    end if;
    if p_customer_id is null then
      perform private.fail('CUSTOMER_REQUIRED');
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(p_payments, '[]')) e
               where e ->> 'method' = 'due' and coalesce((e ->> 'amount_paisa')::numeric, 0) > 0) then
      perform private.fail('ACCOUNT_PAYMENT_WITH_DUE');
    end if;
  end if;
  if p_customer_id is not null then
    perform 1 from public.customers where id = p_customer_id and shop_id = p_shop_id for update;
    if not found then
      perform private.fail('NOT_FOUND', 'customer');
    end if;
    v_before := private.customer_due(p_customer_id);
  end if;

  v_sale := public.create_sale(p_shop_id, p_customer_id, p_price_type, p_approval_id, p_items, p_payments, p_client_ref, p_note);
  if (v_sale ->> 'duplicate')::boolean then
    return v_sale || jsonb_build_object('balance_before_paisa', null, 'account_paid_paisa', 0,
      'balance_after_paisa', case when p_customer_id is null then null else private.customer_due(p_customer_id) end);
  end if;

  if v_amount > 0 then
    v_pay := public.record_customer_payment(p_customer_id, v_method::public.collect_method, v_amount::bigint,
      p_account_payment ->> 'reference', true);
    update public.customer_payments set sale_id = (v_sale ->> 'id')::uuid where id = (v_pay ->> 'id')::uuid;
  end if;

  return v_sale || jsonb_build_object(
    'balance_before_paisa', v_before,
    'account_paid_paisa', v_amount::bigint,
    'balance_after_paisa', case when p_customer_id is null then null else private.customer_due(p_customer_id) end);
end $$;

notify pgrst, 'reload schema';
