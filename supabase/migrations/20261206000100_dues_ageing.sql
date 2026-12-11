-- Collections: due dates, payment allocation and dues ageing.
--
-- Until now the shop ledger was a flat running balance: it could say a shop owed
-- ৳3.2 lakh but not which invoices that was, nor how old any of it was. A
-- distributor collects by ringing the oldest debt first, so the ledger needs
-- three things it did not have: a due date on every charge, a record of which
-- charge each credit cleared, and buckets by age.
--
-- No existing RPC is rewritten. Due dates and allocation are triggers on
-- `shop_ledger_entries`, so every path that already writes the ledger --
-- `confirm_invoice_receipt`, `record_shop_payment`, `create_shop_return`,
-- `record_ledger_adjustment` -- gets this behaviour unchanged.

-- ---------------------------------------------------------------------------
-- Payment terms
-- ---------------------------------------------------------------------------

-- D12 (new): how many days a shop has to pay. Per-shop override allowed.
insert into public.business_rules (key, shop_id, value) values ('payment_terms_days', null, '30')
on conflict do nothing;

-- Snapshotted on the invoice at creation, like billing_mode (R3): changing the
-- rule later must never re-age invoices that already went out.
alter table public.depot_invoices add column if not exists payment_terms_days integer;

create or replace function private.invoice_terms()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.payment_terms_days is null then
    new.payment_terms_days := greatest(0, coalesce(
      (private.rule('payment_terms_days', new.shop_id) #>> '{}')::integer, 30));
  end if;
  return new;
end $$;

drop trigger if exists invoice_terms on public.depot_invoices;
create trigger invoice_terms before insert on public.depot_invoices
  for each row execute function private.invoice_terms();

update public.depot_invoices set payment_terms_days = 30 where payment_terms_days is null;

-- ---------------------------------------------------------------------------
-- Due dates on ledger charges
-- ---------------------------------------------------------------------------

-- Null on credits (a payment is not owed); set on every charge.
alter table public.shop_ledger_entries add column if not exists due_date date;

create or replace function private.ledger_due_date()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_terms integer;
begin
  if new.amount_paisa > 0 and new.due_date is null then
    -- R1: an invoice becomes a debt when the shop confirms receipt, so the
    -- terms run from the entry, not from the day the invoice was raised.
    if new.ref_table = 'depot_invoices' and new.ref_id is not null then
      select i.payment_terms_days into v_terms from public.depot_invoices i where i.id = new.ref_id;
    end if;
    v_terms := coalesce(v_terms,
      (private.rule('payment_terms_days', new.shop_id) #>> '{}')::integer, 30);
    new.due_date := private.dhaka_date(coalesce(new.entry_at, now())) + greatest(0, v_terms);
  end if;
  return new;
end $$;

drop trigger if exists ledger_due_date on public.shop_ledger_entries;
create trigger ledger_due_date before insert on public.shop_ledger_entries
  for each row execute function private.ledger_due_date();

-- ---------------------------------------------------------------------------
-- Allocation: which charge each credit cleared
-- ---------------------------------------------------------------------------

create table if not exists public.shop_ledger_allocations (
  id uuid primary key default gen_random_uuid(),
  credit_entry_id uuid not null references public.shop_ledger_entries (id) on delete cascade,
  charge_entry_id uuid not null references public.shop_ledger_entries (id) on delete cascade,
  amount_paisa bigint not null check (amount_paisa > 0),
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (credit_entry_id, charge_entry_id)
);
create index if not exists shop_ledger_allocations_charge on public.shop_ledger_allocations (charge_entry_id);

alter table public.shop_ledger_allocations enable row level security;

create policy shop_ledger_allocations_select on public.shop_ledger_allocations for select to authenticated
  using (exists (select 1 from public.shop_ledger_entries e
                 where e.id = charge_entry_id and private.can_read_shop_admin(e.shop_id)));

-- How much of a charge is still owed, or how much of a credit is still unapplied.
create or replace function private.entry_unapplied(p_entry_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select case
    when e.amount_paisa > 0 then
      e.amount_paisa - coalesce((select sum(a.amount_paisa) from public.shop_ledger_allocations a
                                 where a.charge_entry_id = e.id), 0)
    else
      (-e.amount_paisa) - coalesce((select sum(a.amount_paisa) from public.shop_ledger_allocations a
                                    where a.credit_entry_id = e.id), 0)
  end::bigint
  from public.shop_ledger_entries e where e.id = p_entry_id
$$;

-- Oldest due first, then oldest entry. The rule a collector expects.
create or replace function private.allocate_credit(p_credit_entry_id uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_credit public.shop_ledger_entries;
  v_left bigint;
  v_charge record;
  v_take bigint;
begin
  select * into v_credit from public.shop_ledger_entries where id = p_credit_entry_id;
  if v_credit.id is null or v_credit.amount_paisa >= 0 then
    return 0;
  end if;
  v_left := private.entry_unapplied(p_credit_entry_id);
  for v_charge in
    select e.id, private.entry_unapplied(e.id) as outstanding
    from public.shop_ledger_entries e
    where e.shop_id = v_credit.shop_id and e.amount_paisa > 0
    order by e.due_date, e.entry_at, e.seq
  loop
    exit when v_left <= 0;
    if v_charge.outstanding > 0 then
      v_take := least(v_left, v_charge.outstanding);
      insert into public.shop_ledger_allocations (credit_entry_id, charge_entry_id, amount_paisa, created_by)
      values (p_credit_entry_id, v_charge.id, v_take, auth.uid())
      on conflict (credit_entry_id, charge_entry_id)
        do update set amount_paisa = public.shop_ledger_allocations.amount_paisa + v_take;
      v_left := v_left - v_take;
    end if;
  end loop;
  return v_left;
end $$;

create or replace function private.ledger_allocate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.amount_paisa < 0 then
    perform private.allocate_credit(new.id);
  end if;
  return null;
end $$;

drop trigger if exists ledger_allocate on public.shop_ledger_entries;
create trigger ledger_allocate after insert on public.shop_ledger_entries
  for each row execute function private.ledger_allocate();

-- ---------------------------------------------------------------------------
-- Backfill: age what is already on the books, then apply existing credits
-- ---------------------------------------------------------------------------

-- The ledger is append-only (`shop_ledger_immutable`), so the one-off backfill
-- of a column that did not exist when these rows were written has to step
-- around that trigger. Nothing after this migration ever updates a ledger row:
-- `ledger_due_date` sets the date at insert.
alter table public.shop_ledger_entries disable trigger shop_ledger_immutable;

update public.shop_ledger_entries e
set due_date = private.dhaka_date(e.entry_at)
  + greatest(0, coalesce((select i.payment_terms_days from public.depot_invoices i where i.id = e.ref_id), 30))
where e.amount_paisa > 0 and e.due_date is null;

alter table public.shop_ledger_entries enable trigger shop_ledger_immutable;

do $$
declare
  v_id uuid;
begin
  for v_id in select id from public.shop_ledger_entries where amount_paisa < 0 order by entry_at, seq loop
    perform private.allocate_credit(v_id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Reading the dues
-- ---------------------------------------------------------------------------

-- Every charge with something still owed, oldest due first. The "oldest dues
-- first" list the depot works down when it rings a shop.
create or replace function public.shop_open_charges(p_shop_id uuid)
returns table (id uuid, entry_at timestamptz, due_date date, type public.ledger_type, note text,
               ref_table text, ref_id uuid, amount_paisa bigint, outstanding_paisa bigint, days_overdue integer)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.entry_at, e.due_date, e.type, e.note, e.ref_table, e.ref_id, e.amount_paisa,
         private.entry_unapplied(e.id),
         greatest(0, private.dhaka_date() - e.due_date)::integer
  from public.shop_ledger_entries e
  where e.shop_id = p_shop_id and e.amount_paisa > 0 and private.entry_unapplied(e.id) > 0
  order by e.due_date, e.entry_at, e.seq
$$;

-- Dues by age, per shop. Hishab's five steps, which is what collectors ask for.
-- p_shop_id null = every shop the caller may read.
create or replace function public.shop_dues_ageing(p_shop_id uuid default null)
returns table (shop_id uuid, shop_name text, shop_phone text, outstanding_paisa bigint,
               not_due_paisa bigint, d1_30_paisa bigint, d31_60_paisa bigint,
               d61_90_paisa bigint, over_90_paisa bigint, oldest_days integer)
language sql stable security invoker set search_path = '' as $$
  with open as (
    select e.shop_id, private.entry_unapplied(e.id) as amt,
           greatest(0, private.dhaka_date() - e.due_date) as overdue
    from public.shop_ledger_entries e
    where e.amount_paisa > 0
      and (p_shop_id is null or e.shop_id = p_shop_id)
      and private.entry_unapplied(e.id) > 0
  )
  select s.id, s.name, s.phone,
         coalesce(sum(o.amt), 0)::bigint,
         coalesce(sum(o.amt) filter (where o.overdue = 0), 0)::bigint,
         coalesce(sum(o.amt) filter (where o.overdue between 1 and 30), 0)::bigint,
         coalesce(sum(o.amt) filter (where o.overdue between 31 and 60), 0)::bigint,
         coalesce(sum(o.amt) filter (where o.overdue between 61 and 90), 0)::bigint,
         coalesce(sum(o.amt) filter (where o.overdue > 90), 0)::bigint,
         coalesce(max(o.overdue), 0)::integer
  from public.shops s
  join open o on o.shop_id = s.id
  where s.type <> 'depot' and (p_shop_id is null or s.id = p_shop_id)
  group by s.id, s.name, s.phone
  having coalesce(sum(o.amt), 0) > 0
  order by coalesce(sum(o.amt), 0) desc
$$;

-- ---------------------------------------------------------------------------
-- Writing: manual allocation and opening balances
-- ---------------------------------------------------------------------------

-- Tick the invoices a payment clears instead of taking oldest-first.
-- p_items: [{charge_entry_id, amount_paisa}]; null re-runs oldest-first.
create or replace function public.allocate_shop_payment(p_payment_id uuid, p_items jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.shop_payments;
  v_credit public.shop_ledger_entries;
  v_item record;
  v_left bigint;
  v_outstanding bigint;
begin
  perform private.require_depot_admin();
  select * into v_pay from public.shop_payments where id = p_payment_id;
  if v_pay.id is null then
    perform private.fail('NOT_FOUND', 'payment');
  end if;
  select * into v_credit from public.shop_ledger_entries
  where ref_table = 'shop_payments' and ref_id = p_payment_id;
  if v_credit.id is null then
    perform private.fail('NOT_FOUND', 'ledger entry');
  end if;

  delete from public.shop_ledger_allocations where credit_entry_id = v_credit.id;
  if p_items is null then
    v_left := private.allocate_credit(v_credit.id);
  else
    v_left := -v_credit.amount_paisa;
    for v_item in
      select (e ->> 'charge_entry_id')::uuid as charge_id, (e ->> 'amount_paisa')::bigint as amount
      from jsonb_array_elements(p_items) e
    loop
      if v_item.amount is null or v_item.amount <= 0 then
        perform private.fail('INVALID_AMOUNT');
      end if;
      if not exists (select 1 from public.shop_ledger_entries e
                     where e.id = v_item.charge_id and e.shop_id = v_pay.shop_id and e.amount_paisa > 0) then
        perform private.fail('NOT_FOUND', 'charge ' || v_item.charge_id);
      end if;
      v_outstanding := private.entry_unapplied(v_item.charge_id);
      if v_item.amount > v_outstanding then
        perform private.fail('OVERPAYMENT', 'due=' || v_outstanding);
      end if;
      if v_item.amount > v_left then
        perform private.fail('PAYMENT_MISMATCH');
      end if;
      insert into public.shop_ledger_allocations (credit_entry_id, charge_entry_id, amount_paisa, created_by)
      values (v_credit.id, v_item.charge_id, v_item.amount, auth.uid());
      v_left := v_left - v_item.amount;
    end loop;
  end if;
  perform private.audit('allocate', 'shop_payment', p_payment_id, v_pay.shop_id, null,
    jsonb_build_object('items', p_items, 'unapplied_paisa', v_left));
  return jsonb_build_object('unapplied_paisa', v_left);
end $$;

-- G6: carry the paper khata over. Unlike a plain adjustment this takes the date
-- the balance is really as of, so it ages honestly from day one.
create or replace function public.record_opening_balance(
  p_shop_id uuid, p_amount_paisa bigint, p_as_of date, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_depot_admin();
  if not exists (select 1 from public.shops where id = p_shop_id and type <> 'depot') then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if p_as_of is null or p_as_of > private.dhaka_date() then
    perform private.fail('INVALID_AMOUNT', 'as_of');
  end if;
  insert into public.shop_ledger_entries (shop_id, type, amount_paisa, note, entry_at, due_date, created_by)
  values (p_shop_id, 'adjustment', p_amount_paisa,
          coalesce(nullif(trim(p_note), ''), 'Opening balance'),
          p_as_of::timestamp at time zone 'Asia/Dhaka', p_as_of, auth.uid())
  returning id into v_id;
  perform private.audit('opening_balance', 'shop_ledger', v_id, p_shop_id, null,
    jsonb_build_object('amount_paisa', p_amount_paisa, 'as_of', p_as_of));
  return jsonb_build_object('id', v_id, 'due_paisa', private.shop_due(p_shop_id));
end $$;
