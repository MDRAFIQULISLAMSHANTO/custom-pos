-- QA B1, C1, C3, B13: a purchase always names its supplier and bill, can be paid in the same save,
-- and every bill knows what is still open on it.

alter table public.purchases add column received_on date;
alter table public.supplier_payments add column purchase_id uuid references public.purchases (id);
create index supplier_payments_purchase_idx on public.supplier_payments (purchase_id) where purchase_id is not null;

-- As before, except that the terms run from the day the goods came in.
create or replace function private.purchase_supplier()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.supplier_id is null then
    new.supplier_id := private.supplier_by_name(new.shop_id, new.supplier_name);
  end if;
  -- The same bill entered twice is the commonest costly mistake: it pays the
  -- supplier's money in twice and doubles the stock.
  if new.supplier_id is not null and nullif(trim(coalesce(new.supplier_invoice_no, '')), '') is not null
     and exists (
       select 1 from public.purchases p
        where p.shop_id = new.shop_id and p.supplier_id = new.supplier_id
          and lower(trim(p.supplier_invoice_no)) = lower(trim(new.supplier_invoice_no))
          and p.voided_at is null and p.id <> new.id
     ) then
    perform private.fail('DUPLICATE_BILL', 'bill=' || trim(new.supplier_invoice_no));
  end if;
  if new.due_date is null and new.supplier_id is not null then
    new.due_date := coalesce(new.received_on, private.dhaka_date(new.created_at))
      + private.supplier_terms(new.supplier_id, new.shop_id);
  end if;
  return new;
end $$;

drop function public.create_purchase(uuid, text, text, jsonb, text);
create function public.create_purchase(
  p_shop_id uuid, p_supplier_name text, p_supplier_invoice_no text, p_items jsonb, p_note text default null,
  p_received_on date default null, p_paid_paisa bigint default 0,
  p_paid_from public.shop_payment_method default null, p_pay_by date default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_shop public.shops;
  v_id uuid;
  v_no bigint;
  v_total bigint := 0;
  v_kind text;
  v_item record;
  v_product public.products;
  v_received date := coalesce(p_received_on, private.dhaka_date());
  v_paid bigint := coalesce(p_paid_paisa, 0);
  v_supplier uuid;
  v_payment jsonb;
begin
  select * into v_shop from public.shops where id = p_shop_id;
  if v_shop.id is null then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  v_me := private.assert_can_write(p_shop_id);
  if v_shop.type = 'depot' and v_me.role = 'depot_admin' then
    v_kind := 'company';
  elsif v_shop.type = 'own_business' and v_me.role = 'shop_admin' then
    v_kind := 'own';
  else
    perform private.fail('NOT_PERMITTED');
  end if;

  if nullif(trim(p_supplier_name), '') is null then
    perform private.fail('SUPPLIER_REQUIRED');
  end if;
  if nullif(trim(p_supplier_invoice_no), '') is null then
    perform private.fail('BILL_NO_REQUIRED');
  end if;
  if v_received > private.dhaka_date() or p_pay_by < v_received then
    perform private.fail('INVALID_DATE');
  end if;
  if v_paid < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if v_paid > 0 and p_paid_from is null then
    perform private.fail('INVALID_METHOD');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;

  v_no := private.next_no(p_shop_id, 'purchase');
  insert into public.purchases (purchase_no, shop_id, kind, supplier_name, supplier_invoice_no, total_paisa, note, received_on, due_date, created_by)
  values (v_no, p_shop_id, v_kind, trim(p_supplier_name), trim(p_supplier_invoice_no), 0, p_note, v_received, p_pay_by, auth.uid())
  returning id, supplier_id into v_id, v_supplier;

  for v_item in
    select (e ->> 'product_id')::uuid as product_id, (e ->> 'qty')::numeric as qty,
           (e ->> 'unit_cost_paisa')::numeric as unit_cost
    from jsonb_array_elements(p_items) e
  loop
    if v_item.qty is null or v_item.qty <= 0 or v_item.qty <> trunc(v_item.qty) then
      perform private.fail('INVALID_QTY');
    end if;
    if v_item.unit_cost is null or v_item.unit_cost < 0 or v_item.unit_cost <> trunc(v_item.unit_cost) then
      perform private.fail('INVALID_AMOUNT');
    end if;
    select * into v_product from public.products where id = v_item.product_id;
    if v_product.id is null or v_product.owner_shop_id <> p_shop_id then
      perform private.fail('NOT_FOUND', 'product ' || coalesce(v_item.product_id::text, ''));
    end if;
    insert into public.purchase_items (purchase_id, product_id, qty, unit_cost_paisa, line_total_paisa, created_by)
    values (v_id, v_item.product_id, v_item.qty::int, v_item.unit_cost::bigint,
            v_item.qty::bigint * v_item.unit_cost::bigint, auth.uid());
    perform private.move(p_shop_id, v_item.product_id, 'saleable', v_item.qty::int, v_item.unit_cost::bigint,
      case when v_kind = 'company' then 'company_purchase' else 'own_purchase' end::public.movement_type,
      'purchases', v_id);
    v_total := v_total + v_item.qty::bigint * v_item.unit_cost::bigint;
  end loop;

  if v_paid > v_total then
    perform private.fail('OVERPAYMENT', 'due=' || v_total);
  end if;
  update public.purchases set total_paisa = v_total where id = v_id;
  perform private.audit('create', 'purchase', v_id, p_shop_id, null,
    jsonb_build_object('purchase_no', v_no, 'total_paisa', v_total, 'received_on', v_received, 'items', p_items));
  if v_paid > 0 then
    v_payment := public.record_supplier_payment(v_supplier, p_paid_from, v_paid, trim(p_supplier_invoice_no));
    update public.supplier_payments set purchase_id = v_id where id = (v_payment ->> 'id')::uuid;
  end if;
  return jsonb_build_object('id', v_id, 'purchase_no', v_no, 'total_paisa', v_total, 'paid_paisa', v_paid);
end $$;

-- What is still open on every charge. Money paid with a bill, and the reversal of a voided bill,
-- count against that bill; everything else clears the oldest charge first.
create function private.supplier_charges(p_shop_id uuid)
returns table (supplier_id uuid, purchase_id uuid, amount_paisa bigint, open_paisa bigint, due_date date)
language sql stable security definer set search_path = '' as $$
  with entries as (
    select e.*, case when e.ref_table = 'purchases' then e.ref_id
                     when e.ref_table = 'supplier_payments' then p.purchase_id end as bill
      from public.supplier_ledger_entries e
      left join public.supplier_payments p on e.ref_table = 'supplier_payments' and p.id = e.ref_id
     where e.shop_id = p_shop_id
  ),
  credits as (
    select e.supplier_id, sum(-e.amount_paisa) as total from entries e where e.amount_paisa < 0 group by 1
  ),
  own as (
    select e.bill, sum(-e.amount_paisa) as paid from entries e where e.amount_paisa < 0 and e.bill is not null group by 1
  ),
  charges as (
    select e.supplier_id, case when e.type = 'purchase' then e.bill end as bill, e.amount_paisa,
           e.amount_paisa - least(e.amount_paisa, coalesce(o.paid, 0)) as rest,
           coalesce(e.due_date, private.dhaka_date(e.entry_at)) as due_date, e.entry_at, e.seq
      from entries e left join own o on o.bill = e.bill and e.type = 'purchase'
     where e.amount_paisa > 0
  ),
  ranked as (
    select c.*,
      coalesce(cr.total, 0) - sum(c.amount_paisa - c.rest) over (partition by c.supplier_id) as pool,
      coalesce(sum(c.rest) over (partition by c.supplier_id order by c.due_date, c.entry_at, c.seq
        rows between unbounded preceding and 1 preceding), 0) as earlier
      from charges c left join credits cr on cr.supplier_id = c.supplier_id
  )
  select r.supplier_id, r.bill, r.amount_paisa::bigint,
         (r.rest - greatest(0, least(r.rest, r.pool - r.earlier)))::bigint, r.due_date
    from ranked r
$$;

create or replace function public.supplier_dues_ageing(p_shop_id uuid)
returns table (
  supplier_id uuid, supplier_name text, supplier_phone text, outstanding_paisa bigint,
  not_due_paisa bigint, d1_30_paisa bigint, d31_60_paisa bigint, d61_90_paisa bigint,
  over_90_paisa bigint, oldest_days integer
) language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := private.dhaka_date();
begin
  -- D11 applies: an own-business shop's supplier bills are its own private data,
  -- so the depot sees them only when `depot_visibility_own_business` says so.
  if not (private.can_read_shop_admin(p_shop_id) and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select s.id, s.name, s.phone, sum(c.open_paisa)::bigint,
    coalesce(sum(c.open_paisa) filter (where v_today - c.due_date <= 0), 0)::bigint,
    coalesce(sum(c.open_paisa) filter (where v_today - c.due_date between 1 and 30), 0)::bigint,
    coalesce(sum(c.open_paisa) filter (where v_today - c.due_date between 31 and 60), 0)::bigint,
    coalesce(sum(c.open_paisa) filter (where v_today - c.due_date between 61 and 90), 0)::bigint,
    coalesce(sum(c.open_paisa) filter (where v_today - c.due_date > 90), 0)::bigint,
    greatest(0, max(v_today - c.due_date))::integer
  from private.supplier_charges(p_shop_id) c
  join public.suppliers s on s.id = c.supplier_id
  where c.open_paisa > 0
  group by s.id, s.name, s.phone;
end $$;

create or replace function public.supplier_bills_due(p_shop_id uuid, p_days integer default 7)
returns table (
  purchase_id uuid, purchase_no bigint, supplier_id uuid, supplier_name text,
  supplier_invoice_no text, total_paisa bigint, outstanding_paisa bigint,
  due_date date, days_overdue integer
) language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := private.dhaka_date();
begin
  if not (private.can_read_shop_admin(p_shop_id) and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  select p.id, p.purchase_no, s.id, s.name, p.supplier_invoice_no, c.amount_paisa, c.open_paisa,
    c.due_date, greatest(0, v_today - c.due_date)::integer
  from private.supplier_charges(p_shop_id) c
  join public.purchases p on p.id = c.purchase_id
  join public.suppliers s on s.id = c.supplier_id
  where p.voided_at is null and c.open_paisa > 0
    and c.due_date <= v_today + greatest(0, coalesce(p_days, 7))
  order by c.due_date, p.purchase_no;
end $$;

-- An advance to one supplier does not lower what is owed to another: only real debts are added up.
create or replace function private.opening_items(p_shop_id uuid)
returns table (item text, ord integer, value bigint)
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.shops where id = p_shop_id)
  select 'products', 1, (select count(*) from public.stock_balances b where b.shop_id = p_shop_id and b.saleable_qty > 0)::bigint
  union all
  select 'stock', 2, coalesce((select sum(b.saleable_qty) from public.stock_balances b where b.shop_id = p_shop_id), 0)::bigint
  union all
  select 'customer_due', 3, coalesce((
      select sum(d.due) from (select sum(e.amount_paisa) as due from public.customer_ledger_entries e
                              where e.shop_id = p_shop_id group by e.customer_id) d where d.due > 0), 0)::bigint
    from s where s.type <> 'depot'
  union all
  select 'supplier_due', 4, coalesce((
      select sum(d.due) from (select sum(e.amount_paisa) as due from public.supplier_ledger_entries e
                              where e.shop_id = p_shop_id group by e.supplier_id) d where d.due > 0), 0)::bigint
    from s where s.type <> 'partnership'
  union all
  select 'depot_due', 5, private.shop_due(p_shop_id) from s where s.type <> 'depot'
  union all
  select 'shops_due', 6, coalesce((
      select sum(d.due) from (select sum(e.amount_paisa) as due from public.shop_ledger_entries e
                              group by e.shop_id) d where d.due > 0), 0)::bigint
    from s where s.type = 'depot'
  union all
  select 'cash', 7, null
$$;

revoke execute on function public.create_purchase(uuid, text, text, jsonb, text, date, bigint, public.shop_payment_method, date) from public, anon;
grant execute on function public.create_purchase(uuid, text, text, jsonb, text, date, bigint, public.shop_payment_method, date) to authenticated;
revoke execute on function private.supplier_charges(uuid) from public, anon, authenticated;
