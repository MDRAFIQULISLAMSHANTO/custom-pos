-- ---------------------------------------------------------------------------
-- Suppliers (G3): who the depot and own-business shops buy from, what is still
-- owed to each, by age, and which bills fall due this week.
--
-- `create_purchase` and `void_purchase` are not rewritten. A purchase already
-- carries a free-text `supplier_name`; a BEFORE INSERT trigger turns that into
-- a real supplier row, and two AFTER UPDATE triggers hook the two updates those
-- RPCs already make (total_paisa at the end of a purchase, voided_at on a void)
-- to keep the supplier ledger in step.
-- ---------------------------------------------------------------------------

-- D13 (new): how many days we have to pay a supplier. Per-shop override allowed,
-- and a supplier's own terms override both.
insert into public.business_rules (key, shop_id, value) values ('supplier_terms_days', null, '30')
on conflict do nothing;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id),
  name text not null check (length(trim(name)) > 0),
  phone text,
  address text,
  -- Null falls back to the `supplier_terms_days` rule (D-rules, never hard-coded).
  payment_terms_days integer check (payment_terms_days is null or payment_terms_days >= 0),
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);
-- One supplier per name per shop, however it was typed.
create unique index suppliers_name_idx on public.suppliers (shop_id, lower(trim(name)));

create type public.supplier_ledger_type as enum ('purchase', 'payment', 'adjustment', 'void', 'return');

create table public.supplier_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  shop_id uuid not null references public.shops (id),
  supplier_id uuid not null references public.suppliers (id),
  type public.supplier_ledger_type not null,
  -- Signed: + we owe the supplier more, − we have paid or been credited.
  amount_paisa bigint not null check (amount_paisa <> 0),
  due_date date,
  ref_table text,
  ref_id uuid,
  note text,
  entry_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index supplier_ledger_idx on public.supplier_ledger_entries (supplier_id, due_date, entry_at, seq);
create trigger supplier_ledger_immutable before update or delete on public.supplier_ledger_entries
  for each row execute function private.forbid_change();

create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  payment_no bigint not null,
  shop_id uuid not null references public.shops (id),
  supplier_id uuid not null references public.suppliers (id),
  method public.shop_payment_method not null,
  amount_paisa bigint not null check (amount_paisa > 0),
  reference text,
  note text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (shop_id, payment_no)
);

alter table public.purchases
  add column if not exists supplier_id uuid references public.suppliers (id),
  add column if not exists due_date date;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.supplier_terms(p_supplier_id uuid, p_shop_id uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select greatest(0, coalesce(
    (select s.payment_terms_days from public.suppliers s where s.id = p_supplier_id),
    (private.rule('supplier_terms_days', p_shop_id) #>> '{}')::integer,
    30))
$$;

-- Finds or creates the supplier a typed name refers to. Used by the purchase
-- trigger and by the supplier screen.
create function private.supplier_by_name(p_shop_id uuid, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_name text := nullif(trim(p_name), '');
begin
  if v_name is null then
    return null;
  end if;
  select id into v_id from public.suppliers
   where shop_id = p_shop_id and lower(trim(name)) = lower(v_name);
  if v_id is null then
    insert into public.suppliers (shop_id, name, created_by) values (p_shop_id, v_name, auth.uid())
    returning id into v_id;
  end if;
  return v_id;
end $$;

create function private.supplier_due(p_supplier_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_paisa), 0)::bigint
    from public.supplier_ledger_entries where supplier_id = p_supplier_id
$$;

create function private.supplier_ledger(
  p_shop_id uuid, p_supplier_id uuid, p_type public.supplier_ledger_type, p_amount bigint,
  p_ref_table text, p_ref_id uuid, p_note text default null,
  p_entry_at timestamptz default now(), p_due_date date default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_amount <> 0 and p_supplier_id is not null then
    insert into public.supplier_ledger_entries
      (shop_id, supplier_id, type, amount_paisa, due_date, ref_table, ref_id, note, entry_at, created_by)
    values (p_shop_id, p_supplier_id, p_type, p_amount,
      case when p_amount > 0 then coalesce(p_due_date, private.dhaka_date(coalesce(p_entry_at, now()))
        + private.supplier_terms(p_supplier_id, p_shop_id)) end,
      p_ref_table, p_ref_id, p_note, coalesce(p_entry_at, now()), auth.uid());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Purchase triggers
-- ---------------------------------------------------------------------------

create function private.purchase_supplier()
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
    new.due_date := private.dhaka_date(new.created_at)
      + private.supplier_terms(new.supplier_id, new.shop_id);
  end if;
  return new;
end $$;

drop trigger if exists purchase_supplier on public.purchases;
create trigger purchase_supplier before insert on public.purchases
  for each row execute function private.purchase_supplier();

-- `create_purchase` inserts the purchase with a zero total, adds the items, then
-- writes the total in one update. That update is the moment the bill is real.
create function private.purchase_ledger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.total_paisa = 0 and new.total_paisa > 0 and new.voided_at is null then
    perform private.supplier_ledger(new.shop_id, new.supplier_id, 'purchase', new.total_paisa,
      'purchases', new.id, coalesce(nullif(trim(new.supplier_invoice_no), ''), 'Purchase #' || new.purchase_no),
      new.created_at, new.due_date);
  end if;
  return null;
end $$;

drop trigger if exists purchase_ledger on public.purchases;
create trigger purchase_ledger after update of total_paisa on public.purchases
  for each row execute function private.purchase_ledger();

-- `void_purchase` reverses the stock; the bill has to come off the books too.
create function private.purchase_void_ledger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.voided_at is null and new.voided_at is not null and new.total_paisa > 0 then
    perform private.supplier_ledger(new.shop_id, new.supplier_id, 'void', -new.total_paisa,
      'purchases', new.id, 'Void #' || new.purchase_no, new.voided_at);
  end if;
  return null;
end $$;

drop trigger if exists purchase_void_ledger on public.purchases;
create trigger purchase_void_ledger after update of voided_at on public.purchases
  for each row execute function private.purchase_void_ledger();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.suppliers enable row level security;
alter table public.supplier_ledger_entries enable row level security;
alter table public.supplier_payments enable row level security;

create policy suppliers_select on public.suppliers for select to authenticated
  using (private.can_read_shop_admin(shop_id) and private.can_read_shop_private(shop_id));

create policy supplier_ledger_select on public.supplier_ledger_entries for select to authenticated
  using (private.can_read_shop_admin(shop_id) and private.can_read_shop_private(shop_id));

create policy supplier_payments_select on public.supplier_payments for select to authenticated
  using (private.can_read_shop_admin(shop_id) and private.can_read_shop_private(shop_id));

-- ---------------------------------------------------------------------------
-- Writes
-- ---------------------------------------------------------------------------

-- Only the shop that buys keeps suppliers: the depot, and own-business shops.
create function private.assert_can_buy(p_shop_id uuid)
returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_type text;
begin
  v_me := private.assert_can_write(p_shop_id);
  select type into v_type from public.shops where id = p_shop_id;
  if not ((v_type = 'depot' and v_me.role = 'depot_admin')
          or (v_type = 'own_business' and v_me.role = 'shop_admin')) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return v_me;
end $$;

create function public.save_supplier(
  p_shop_id uuid, p_name text, p_phone text default null, p_address text default null,
  p_payment_terms_days integer default null, p_note text default null,
  p_supplier_id uuid default null, p_is_active boolean default true
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_supplier_id;
  v_before public.suppliers;
  v_name text := nullif(trim(p_name), '');
begin
  perform private.assert_can_buy(p_shop_id);
  if v_name is null then
    perform private.fail('NOT_FOUND', 'name');
  end if;
  if p_payment_terms_days is not null and p_payment_terms_days < 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if exists (select 1 from public.suppliers s
              where s.shop_id = p_shop_id and lower(trim(s.name)) = lower(v_name)
                and (v_id is null or s.id <> v_id)) then
    perform private.fail('DUPLICATE_CODE', 'name=' || v_name);
  end if;
  if v_id is null then
    insert into public.suppliers (shop_id, name, phone, address, payment_terms_days, note, created_by)
    values (p_shop_id, v_name, nullif(trim(p_phone), ''), nullif(trim(p_address), ''),
            p_payment_terms_days, nullif(trim(p_note), ''), auth.uid())
    returning id into v_id;
    perform private.audit('create', 'supplier', v_id, p_shop_id, null,
      jsonb_build_object('name', v_name, 'payment_terms_days', p_payment_terms_days));
  else
    select * into v_before from public.suppliers where id = v_id and shop_id = p_shop_id;
    if v_before.id is null then
      perform private.fail('NOT_FOUND', 'supplier');
    end if;
    update public.suppliers set name = v_name, phone = nullif(trim(p_phone), ''),
      address = nullif(trim(p_address), ''), payment_terms_days = p_payment_terms_days,
      note = nullif(trim(p_note), ''), is_active = coalesce(p_is_active, true)
     where id = v_id;
    perform private.audit('update', 'supplier', v_id, p_shop_id, to_jsonb(v_before),
      jsonb_build_object('name', v_name, 'payment_terms_days', p_payment_terms_days, 'is_active', p_is_active));
  end if;
  return jsonb_build_object('id', v_id, 'name', v_name);
end $$;

create function public.record_supplier_payment(
  p_supplier_id uuid, p_method public.shop_payment_method, p_amount_paisa bigint,
  p_reference text default null, p_paid_at timestamptz default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_s public.suppliers;
  v_id uuid;
  v_no bigint;
  v_before bigint;
begin
  select * into v_s from public.suppliers where id = p_supplier_id;
  if v_s.id is null then
    perform private.fail('NOT_FOUND', 'supplier');
  end if;
  perform private.assert_can_buy(v_s.shop_id);
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    perform private.fail('INVALID_AMOUNT');
  end if;
  v_before := private.supplier_due(p_supplier_id);
  v_no := private.next_no(v_s.shop_id, 'supplier_payment');
  insert into public.supplier_payments
    (payment_no, shop_id, supplier_id, method, amount_paisa, reference, note, paid_at, created_by)
  values (v_no, v_s.shop_id, p_supplier_id, p_method, p_amount_paisa, nullif(trim(p_reference), ''),
          p_note, coalesce(p_paid_at, now()), auth.uid())
  returning id into v_id;
  perform private.supplier_ledger(v_s.shop_id, p_supplier_id, 'payment', -p_amount_paisa,
    'supplier_payments', v_id, initcap(p_method::text) || coalesce(' ' || nullif(trim(p_reference), ''), ''),
    coalesce(p_paid_at, now()));
  perform private.audit('create', 'supplier_payment', v_id, v_s.shop_id,
    jsonb_build_object('due_paisa', v_before),
    jsonb_build_object('due_paisa', v_before - p_amount_paisa, 'method', p_method,
      'amount_paisa', p_amount_paisa, 'reference', p_reference));
  return jsonb_build_object('id', v_id, 'payment_no', v_no, 'due_paisa', v_before - p_amount_paisa);
end $$;

-- Carry over what was owed before the app, aged from the date it is really as of.
create function public.record_supplier_adjustment(
  p_supplier_id uuid, p_amount_paisa bigint, p_note text, p_as_of date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.suppliers;
  v_at timestamptz;
begin
  select * into v_s from public.suppliers where id = p_supplier_id;
  if v_s.id is null then
    perform private.fail('NOT_FOUND', 'supplier');
  end if;
  perform private.assert_can_buy(v_s.shop_id);
  if p_amount_paisa is null or p_amount_paisa = 0 or coalesce(trim(p_note), '') = '' then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if p_as_of is not null and p_as_of > private.dhaka_date() then
    perform private.fail('INVALID_AMOUNT', 'as_of');
  end if;
  v_at := coalesce(private.dhaka_start(p_as_of), now());
  perform private.supplier_ledger(v_s.shop_id, p_supplier_id, 'adjustment', p_amount_paisa,
    null, null, trim(p_note), v_at, case when p_amount_paisa > 0 then coalesce(p_as_of, private.dhaka_date()) end);
  perform private.audit('create', 'supplier_adjustment', p_supplier_id, v_s.shop_id, null,
    jsonb_build_object('amount_paisa', p_amount_paisa, 'note', p_note, 'as_of', p_as_of));
end $$;

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------

-- Security invoker: RLS on `suppliers` decides who sees which shop's list.
create function public.suppliers_list(p_shop_id uuid)
returns table (
  id uuid, name text, phone text, address text, payment_terms_days integer, note text,
  is_active boolean, due_paisa bigint, bills integer, last_purchase_at timestamptz
) language sql stable set search_path = '' as $$
  select s.id, s.name, s.phone, s.address, s.payment_terms_days, s.note, s.is_active,
    coalesce((select sum(e.amount_paisa) from public.supplier_ledger_entries e where e.supplier_id = s.id), 0)::bigint,
    (select count(*) from public.purchases p where p.supplier_id = s.id and p.voided_at is null)::integer,
    (select max(p.created_at) from public.purchases p where p.supplier_id = s.id and p.voided_at is null)
  from public.suppliers s
  where s.shop_id = p_shop_id
  order by s.is_active desc, s.name
$$;

create function public.supplier_ledger_view(p_supplier_id uuid, p_from timestamptz default null, p_to timestamptz default null)
returns table (
  id uuid, entry_at timestamptz, type text, note text, amount_paisa bigint,
  due_date date, balance_paisa bigint, ref_table text, ref_id uuid
) language sql stable set search_path = '' as $$
  select e.id, e.entry_at, e.type::text, e.note, e.amount_paisa, e.due_date,
    sum(e.amount_paisa) over (order by e.entry_at, e.seq)::bigint, e.ref_table, e.ref_id
  from public.supplier_ledger_entries e
  where e.supplier_id = p_supplier_id
    and (p_from is null or e.entry_at >= p_from)
    and (p_to is null or e.entry_at <= p_to)
  order by e.entry_at, e.seq
$$;

-- What is owed each supplier, in the same five buckets as the shop-side ageing.
-- Credits are applied oldest-charge-first on the fly: there is nothing on the
-- supplier side to aim a payment at, so no allocation table is needed.
create function public.supplier_dues_ageing(p_shop_id uuid)
returns table (
  supplier_id uuid, supplier_name text, supplier_phone text, outstanding_paisa bigint,
  not_due_paisa bigint, d1_30_paisa bigint, d31_60_paisa bigint, d61_90_paisa bigint,
  over_90_paisa bigint, oldest_days integer
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_s record;
  v_charge record;
  v_credit bigint;
  v_open bigint;
  v_days integer;
  v_today date := private.dhaka_date();
begin
  -- D11 applies: an own-business shop's supplier bills are its own private data,
  -- so the depot sees them only when `depot_visibility_own_business` says so.
  if not (private.can_read_shop_admin(p_shop_id) and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  for v_s in select s.id, s.name, s.phone from public.suppliers s where s.shop_id = p_shop_id loop
    select coalesce(sum(-e.amount_paisa), 0) into v_credit
      from public.supplier_ledger_entries e where e.supplier_id = v_s.id and e.amount_paisa < 0;
    supplier_id := v_s.id; supplier_name := v_s.name; supplier_phone := v_s.phone;
    outstanding_paisa := 0; not_due_paisa := 0; d1_30_paisa := 0;
    d31_60_paisa := 0; d61_90_paisa := 0; over_90_paisa := 0; oldest_days := 0;
    for v_charge in
      select e.amount_paisa, coalesce(e.due_date, private.dhaka_date(e.entry_at)) as due_date
        from public.supplier_ledger_entries e
       where e.supplier_id = v_s.id and e.amount_paisa > 0
       order by coalesce(e.due_date, private.dhaka_date(e.entry_at)), e.entry_at, e.seq
    loop
      v_open := v_charge.amount_paisa - least(v_credit, v_charge.amount_paisa);
      v_credit := greatest(0, v_credit - v_charge.amount_paisa);
      if v_open <= 0 then
        continue;
      end if;
      v_days := v_today - v_charge.due_date;
      outstanding_paisa := outstanding_paisa + v_open;
      oldest_days := greatest(oldest_days, greatest(0, v_days));
      if v_days <= 0 then not_due_paisa := not_due_paisa + v_open;
      elsif v_days <= 30 then d1_30_paisa := d1_30_paisa + v_open;
      elsif v_days <= 60 then d31_60_paisa := d31_60_paisa + v_open;
      elsif v_days <= 90 then d61_90_paisa := d61_90_paisa + v_open;
      else over_90_paisa := over_90_paisa + v_open;
      end if;
    end loop;
    if outstanding_paisa > 0 then
      return next;
    end if;
  end loop;
end $$;

-- The week's cash plan: bills falling due inside `p_days`, and anything already
-- past due, with what is still standing against each.
create function public.supplier_bills_due(p_shop_id uuid, p_days integer default 7)
returns table (
  purchase_id uuid, purchase_no bigint, supplier_id uuid, supplier_name text,
  supplier_invoice_no text, total_paisa bigint, outstanding_paisa bigint,
  due_date date, days_overdue integer
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := private.dhaka_date();
begin
  if not (private.can_read_shop_admin(p_shop_id) and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;
  return query
  with credits as (
    select e.supplier_id, coalesce(sum(-e.amount_paisa), 0)::bigint as paid
      from public.supplier_ledger_entries e
     where e.shop_id = p_shop_id and e.amount_paisa < 0
     group by e.supplier_id
  ),
  all_charges as (
    -- Credits clear the oldest charges first, so everything owed before this
    -- charge decides how much of the payments is left to reach it. Adjustments
    -- count here even though only purchases are listed: they are owed too.
    select e.supplier_id, e.type, e.ref_id, e.amount_paisa, e.due_date, e.entry_at, e.seq,
      coalesce(sum(e.amount_paisa) over (
        partition by e.supplier_id order by coalesce(e.due_date, private.dhaka_date(e.entry_at)), e.entry_at, e.seq
        rows between unbounded preceding and 1 preceding), 0)::bigint as earlier
    from public.supplier_ledger_entries e
    where e.shop_id = p_shop_id and e.amount_paisa > 0
  ),
  charges as (
    select * from all_charges where type = 'purchase' and ref_id is not null
  )
  select p.id, p.purchase_no, s.id, s.name, p.supplier_invoice_no, c.amount_paisa,
    (c.amount_paisa - greatest(0, least(c.amount_paisa, coalesce(cr.paid, 0) - c.earlier)))::bigint,
    c.due_date, greatest(0, v_today - c.due_date)::integer
  from charges c
  join public.purchases p on p.id = c.ref_id
  join public.suppliers s on s.id = c.supplier_id
  left join credits cr on cr.supplier_id = c.supplier_id
  where p.voided_at is null
    and c.due_date <= v_today + greatest(0, coalesce(p_days, 7))
    and (c.amount_paisa - greatest(0, least(c.amount_paisa, coalesce(cr.paid, 0) - c.earlier))) > 0
  order by c.due_date, p.purchase_no;
end $$;

-- ---------------------------------------------------------------------------
-- Backfill: give the purchases already on the books a supplier and a due date
-- ---------------------------------------------------------------------------

do $$
declare
  v_p record;
  v_id uuid;
begin
  for v_p in select * from public.purchases where supplier_id is null order by created_at, purchase_no loop
    v_id := private.supplier_by_name(v_p.shop_id, v_p.supplier_name);
    if v_id is not null then
      update public.purchases
         set supplier_id = v_id,
             due_date = private.dhaka_date(v_p.created_at) + private.supplier_terms(v_id, v_p.shop_id)
       where id = v_p.id;
      if v_p.total_paisa > 0 and v_p.voided_at is null then
        perform private.supplier_ledger(v_p.shop_id, v_id, 'purchase', v_p.total_paisa,
          'purchases', v_p.id, coalesce(nullif(trim(v_p.supplier_invoice_no), ''), 'Purchase #' || v_p.purchase_no),
          v_p.created_at);
      end if;
    end if;
  end loop;
end $$;
