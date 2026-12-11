-- Accounting, in plain words: where money came in and went out, by journal
-- (cash, bKash, Nagad, Rocket, bank). Read-only views over money that already
-- moved through the existing RPCs; nothing here writes.
--
-- security invoker: the caller's RLS decides which rows exist, so a shop sees
-- only its own book and the depot sees what the depot may see (rule 4).
--
-- What counts:
--   in   sale payments (not 'due': a sale on due is not money received),
--        due collected from customers, and (for the depot) shop payments received
--   out  shop payments to the depot (for the paying shop), supplier payments,
--        non-voided expenses (expenses carry no method: cash), and approved
--        customer returns refunded in cash.

create function public.money_book(p_shop_id uuid, p_from date, p_to date)
returns table (
  happened_at timestamptz, business_date date, journal text, direction text,
  amount_paisa bigint, kind text, ref text, party text
)
language sql stable security invoker set search_path = ''
as $$
  select * from (
    select sp.created_at, sp.business_date,
           case sp.method::text when 'card_bank' then 'bank' else sp.method::text end,
           'in', sp.amount_paisa, 'sale', s.bill_no::text, c.name
      from public.sale_payments sp
      join public.sales s on s.id = sp.sale_id
      left join public.customers c on c.id = s.customer_id
     where sp.shop_id = p_shop_id and sp.method <> 'due'
       and sp.business_date between p_from and p_to
    union all
    select cp.created_at, cp.business_date,
           case cp.method::text when 'card_bank' then 'bank' else cp.method::text end,
           'in', cp.amount_paisa, 'due_collected', cp.receipt_no::text, c.name
      from public.customer_payments cp
      left join public.customers c on c.id = cp.customer_id
     where cp.shop_id = p_shop_id
       and cp.business_date between p_from and p_to
    union all
    select pay.received_at, private.dhaka_date(pay.received_at), pay.method::text,
           'out', pay.amount_paisa, 'paid_to_depot', pay.payment_no::text,
           (select d.name from public.shops d where d.type = 'depot' limit 1)
      from public.shop_payments pay
     where pay.shop_id = p_shop_id
       and private.dhaka_date(pay.received_at) between p_from and p_to
    union all
    select pay.received_at, private.dhaka_date(pay.received_at), pay.method::text,
           'in', pay.amount_paisa, 'depot_payment_received', pay.payment_no::text, sh.name
      from public.shop_payments pay
      join public.shops sh on sh.id = pay.shop_id
     where exists (select 1 from public.shops dep where dep.id = p_shop_id and dep.type = 'depot')
       and private.dhaka_date(pay.received_at) between p_from and p_to
    union all
    select sup.paid_at, private.dhaka_date(sup.paid_at), sup.method::text,
           'out', sup.amount_paisa, 'paid_to_supplier', sup.payment_no::text, su.name
      from public.supplier_payments sup
      left join public.suppliers su on su.id = sup.supplier_id
     where sup.shop_id = p_shop_id
       and private.dhaka_date(sup.paid_at) between p_from and p_to
    union all
    select e.created_at, e.spent_on, 'cash', 'out', e.amount_paisa, 'expense', null, e.category
      from public.expenses e
     where e.shop_id = p_shop_id and e.voided_at is null
       and e.spent_on between p_from and p_to
    union all
    select r.decided_at, r.decided_business_date, 'cash', 'out', r.refund_total_paisa, 'refund',
           r.return_no::text, c.name
      from public.customer_returns r
      left join public.customers c on c.id = r.customer_id
     where r.shop_id = p_shop_id and r.status = 'approved' and r.refund_method = 'cash'
       and r.refund_total_paisa > 0
       and r.decided_business_date between p_from and p_to
  ) b (happened_at, business_date, journal, direction, amount_paisa, kind, ref, party)
  order by b.happened_at desc;
$$;

create function public.money_position(p_shop_id uuid)
returns table (journal text, money_in bigint, money_out bigint, balance bigint)
language sql stable security invoker set search_path = ''
as $$
  select j.journal,
         coalesce(sum(b.amount_paisa) filter (where b.direction = 'in'), 0)::bigint,
         coalesce(sum(b.amount_paisa) filter (where b.direction = 'out'), 0)::bigint,
         coalesce(sum(case when b.direction = 'in' then b.amount_paisa else -b.amount_paisa end), 0)::bigint
    from unnest(array['cash', 'bkash', 'nagad', 'rocket', 'bank']) with ordinality as j (journal, ord)
    left join public.money_book(p_shop_id, date '2000-01-01', date '2999-12-31') b on b.journal = j.journal
   group by j.journal, j.ord
   order by j.ord;
$$;

grant execute on function public.money_book(uuid, date, date) to authenticated, service_role;
grant execute on function public.money_position(uuid) to authenticated, service_role;
revoke execute on function public.money_book(uuid, date, date) from anon, public;
revoke execute on function public.money_position(uuid) from anon, public;
