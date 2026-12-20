-- Promo campaigns (client request, 2026-12-19).
--   The depot admin runs a campaign for chosen shops or for every shop; an own-
--   business shop admin runs one for their own shop. A partnership shop gets its
--   campaigns from the depot only.
--   A campaign has one code. At the counter the code takes a percent (with an
--   optional cap) or a fixed amount off the bill, or off the items of chosen
--   categories. Never off a free gift, and on retail bills only. A campaign can
--   have dates (Dhaka), a total number of uses, a minimum bill and a once-per-
--   saved-customer limit.
--   The discount is spread over the discounted lines to the paisa, so a line
--   total is what the shop really took for it: every report that adds up line
--   totals stays right, and a return gives back what the customer paid.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.promo_campaigns (
  id uuid primary key default gen_random_uuid(),
  -- The depot, or the own-business shop that runs it.
  owner_shop_id uuid not null references public.shops (id),
  name text not null check (length(trim(name)) between 1 and 80),
  -- Stored upper case without spaces; one code means one campaign everywhere.
  code text not null check (code ~ '^[A-Z0-9]{3,20}$'),
  kind text not null check (kind in ('percent', 'fixed')),
  percent int check (percent between 1 and 100),
  amount_paisa bigint check (amount_paisa > 0),
  max_discount_paisa bigint check (max_discount_paisa > 0),
  min_bill_paisa bigint check (min_bill_paisa > 0),
  -- Depot campaigns only: every shop, or the shops in promo_campaign_shops.
  all_shops boolean not null default false,
  starts_on date not null,
  ends_on date,
  max_uses int check (max_uses > 0),
  once_per_customer boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check ((kind = 'percent' and percent is not null and amount_paisa is null)
      or (kind = 'fixed' and amount_paisa is not null and percent is null and max_discount_paisa is null)),
  check (ends_on is null or ends_on >= starts_on)
);
create unique index promo_campaigns_code_key on public.promo_campaigns (code);
create index promo_campaigns_owner_idx on public.promo_campaigns (owner_shop_id, created_at desc);

create table public.promo_campaign_shops (
  campaign_id uuid not null references public.promo_campaigns (id) on delete cascade,
  shop_id uuid not null references public.shops (id),
  primary key (campaign_id, shop_id)
);
create index promo_campaign_shops_shop_idx on public.promo_campaign_shops (shop_id);

create table public.promo_campaign_categories (
  campaign_id uuid not null references public.promo_campaigns (id) on delete cascade,
  category_id uuid not null references public.categories (id),
  primary key (campaign_id, category_id)
);

alter table public.sales
  add column promo_campaign_id uuid references public.promo_campaigns (id),
  add column promo_code text,
  add column discount_paisa bigint not null default 0 check (discount_paisa >= 0);
create index sales_promo_idx on public.sales (promo_campaign_id, customer_id) where promo_campaign_id is not null;

-- line_total_paisa = unit_price_paisa * qty - discount_paisa
alter table public.sale_items
  add column discount_paisa bigint not null default 0 check (discount_paisa >= 0);

-- What a returned line gives back: its share of the line total after the discount.
alter table public.customer_return_items add column refund_paisa bigint;
update public.customer_return_items set refund_paisa = qty::bigint * unit_price_paisa;
alter table public.customer_return_items alter column refund_paisa set not null;
alter table public.customer_return_items add constraint customer_return_items_refund_check check (refund_paisa >= 0);

-- ---------------------------------------------------------------------------
-- Who sees what
-- ---------------------------------------------------------------------------

-- Does this campaign apply at this shop? (Its own campaign, or a depot campaign for it.)
create function private.promo_covers(p_campaign_id uuid, p_shop_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.owner_shop_id = p_shop_id
        or (c.owner_shop_id = private.depot_id() and p_shop_id <> c.owner_shop_id
            and (c.all_shops or exists (select 1 from public.promo_campaign_shops l
                                        where l.campaign_id = c.id and l.shop_id = p_shop_id)))
    from public.promo_campaigns c where c.id = p_campaign_id
  ), false)
$$;

-- Admins only: the owner side reads its campaigns (the depot reads a shop's own
-- campaigns as far as its view of that shop allows); a shop admin also reads
-- the depot campaigns that run at their shop. Staff use a code through check_promo.
create function private.can_read_promo(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() and coalesce((
    select private.can_read_shop_private(c.owner_shop_id)
        or (not private.is_depot_admin()
            and private.can_read_shop(private.my_shop_id())
            and private.promo_covers(c.id, private.my_shop_id()))
    from public.promo_campaigns c where c.id = p_campaign_id
  ), false)
$$;

alter table public.promo_campaigns enable row level security;
alter table public.promo_campaign_shops enable row level security;
alter table public.promo_campaign_categories enable row level security;
create policy promo_campaigns_select on public.promo_campaigns for select to authenticated
  using (private.can_read_promo(id));
-- A shop admin sees only their own shop's row of a depot campaign's shop list.
create policy promo_campaign_shops_select on public.promo_campaign_shops for select to authenticated
  using (private.can_read_promo(campaign_id) and (private.is_depot_admin() or shop_id = private.my_shop_id()));
create policy promo_campaign_categories_select on public.promo_campaign_categories for select to authenticated
  using (private.can_read_promo(campaign_id));
grant select on public.promo_campaigns, public.promo_campaign_shops, public.promo_campaign_categories
  to authenticated, service_role;

-- The depot admin for a depot campaign; an own-business shop admin for their shop's.
create function private.require_promo_owner(p_owner_shop_id uuid)
returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare
  v_shop public.shops;
  v_me public.profiles;
begin
  select * into v_shop from public.shops where id = p_owner_shop_id;
  if v_shop.id is null then
    perform private.fail('NOT_FOUND', 'shop');
  end if;
  if v_shop.type = 'depot' then
    v_me := private.assert_can_write(v_shop.id);
    if v_me.role <> 'depot_admin' then
      perform private.fail('NOT_PERMITTED');
    end if;
  elsif v_shop.type = 'own_business' then
    v_me := private.require_shop_admin(v_shop.id);
  else
    perform private.fail('NOT_PERMITTED', 'partnership campaigns come from the depot');
  end if;
  return v_me;
end $$;

-- ---------------------------------------------------------------------------
-- Running a campaign
-- ---------------------------------------------------------------------------

create function public.save_promo_campaign(
  p_id uuid, p_owner_shop_id uuid, p_name text, p_code text, p_kind text,
  p_percent int, p_amount_paisa bigint, p_max_discount_paisa bigint, p_min_bill_paisa bigint,
  p_all_shops boolean, p_shop_ids uuid[], p_category_ids uuid[],
  p_starts_on date, p_ends_on date, p_max_uses int, p_once_per_customer boolean, p_is_active boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_old public.promo_campaigns;
  v_owner uuid := p_owner_shop_id;
  v_depot uuid := private.depot_id();
  v_id uuid;
  v_name text := trim(coalesce(p_name, ''));
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_starts date := coalesce(p_starts_on, private.dhaka_date());
  v_all boolean := coalesce(p_all_shops, false);
  v_shops uuid[] := array(select distinct x from unnest(coalesce(p_shop_ids, '{}'::uuid[])) x where x is not null);
  v_cats uuid[] := array(select distinct x from unnest(coalesce(p_category_ids, '{}'::uuid[])) x where x is not null);
  v_before jsonb;
begin
  if p_id is not null then
    select * into v_old from public.promo_campaigns where id = p_id for update;
    if v_old.id is null then
      perform private.fail('NOT_FOUND', 'campaign');
    end if;
    -- The owner of a campaign never changes.
    v_owner := v_old.owner_shop_id;
  end if;
  v_me := private.require_promo_owner(v_owner);
  if p_id is not null and p_owner_shop_id is not null and p_owner_shop_id <> v_owner then
    perform private.fail('NOT_PERMITTED');
  end if;

  if v_name = '' then
    perform private.fail('MISSING_NAME');
  end if;
  if length(v_name) > 80 then
    perform private.fail('INVALID_NAME');
  end if;
  if v_code !~ '^[A-Z0-9]{3,20}$' then
    perform private.fail('PROMO_CODE_INVALID');
  end if;
  if p_kind is null or p_kind not in ('percent', 'fixed') then
    perform private.fail('INVALID_AMOUNT', 'kind');
  end if;
  if p_kind = 'percent' and (p_percent is null or p_percent < 1 or p_percent > 100) then
    perform private.fail('INVALID_AMOUNT', 'percent');
  end if;
  if p_kind = 'fixed' and (p_amount_paisa is null or p_amount_paisa <= 0) then
    perform private.fail('INVALID_AMOUNT', 'amount');
  end if;
  if (p_kind = 'percent' and p_max_discount_paisa is not null and p_max_discount_paisa <= 0)
     or (p_min_bill_paisa is not null and p_min_bill_paisa < 0) then
    perform private.fail('INVALID_AMOUNT');
  end if;
  if p_ends_on is not null and p_ends_on < v_starts then
    perform private.fail('INVALID_DATE');
  end if;
  if p_max_uses is not null and p_max_uses <= 0 then
    perform private.fail('INVALID_QTY', 'max_uses');
  end if;

  if v_owner = v_depot then
    if not v_all and coalesce(array_length(v_shops, 1), 0) = 0 then
      perform private.fail('PROMO_NO_SHOPS');
    end if;
    if exists (select 1 from unnest(v_shops) x left join public.shops s on s.id = x
               where s.id is null or s.type = 'depot') then
      perform private.fail('NOT_FOUND', 'shop');
    end if;
    if v_all then
      v_shops := '{}';
    end if;
  else
    -- A shop's own campaign runs at that shop only.
    v_all := false;
    v_shops := '{}';
  end if;
  if exists (select 1 from unnest(v_cats) x left join public.categories c on c.id = x where c.id is null) then
    perform private.fail('NOT_FOUND', 'category');
  end if;

  if exists (select 1 from public.promo_campaigns where code = v_code and id is distinct from p_id) then
    perform private.fail('PROMO_CODE_TAKEN');
  end if;

  if v_old.id is not null then
    v_before := to_jsonb(v_old) || jsonb_build_object(
      'shop_ids', (select coalesce(jsonb_agg(shop_id order by shop_id), '[]') from public.promo_campaign_shops where campaign_id = v_old.id),
      'category_ids', (select coalesce(jsonb_agg(category_id order by category_id), '[]') from public.promo_campaign_categories where campaign_id = v_old.id));
  end if;

  begin
    if v_old.id is null then
      insert into public.promo_campaigns (owner_shop_id, name, code, kind, percent, amount_paisa, max_discount_paisa,
        min_bill_paisa, all_shops, starts_on, ends_on, max_uses, once_per_customer, is_active, created_by, updated_by)
      values (v_owner, v_name, v_code, p_kind,
        case when p_kind = 'percent' then p_percent end,
        case when p_kind = 'fixed' then p_amount_paisa end,
        case when p_kind = 'percent' then p_max_discount_paisa end,
        nullif(p_min_bill_paisa, 0), v_all, v_starts, p_ends_on, p_max_uses,
        coalesce(p_once_per_customer, false), coalesce(p_is_active, true), v_me.user_id, v_me.user_id)
      returning id into v_id;
    else
      update public.promo_campaigns set name = v_name, code = v_code, kind = p_kind,
        percent = case when p_kind = 'percent' then p_percent end,
        amount_paisa = case when p_kind = 'fixed' then p_amount_paisa end,
        max_discount_paisa = case when p_kind = 'percent' then p_max_discount_paisa end,
        min_bill_paisa = nullif(p_min_bill_paisa, 0), all_shops = v_all, starts_on = v_starts, ends_on = p_ends_on,
        max_uses = p_max_uses, once_per_customer = coalesce(p_once_per_customer, false),
        is_active = coalesce(p_is_active, true), updated_at = now(), updated_by = v_me.user_id
      where id = v_old.id returning id into v_id;
      delete from public.promo_campaign_shops where campaign_id = v_id;
      delete from public.promo_campaign_categories where campaign_id = v_id;
    end if;
  exception when unique_violation then
    perform private.fail('PROMO_CODE_TAKEN');
  end;

  insert into public.promo_campaign_shops (campaign_id, shop_id) select v_id, x from unnest(v_shops) x;
  insert into public.promo_campaign_categories (campaign_id, category_id) select v_id, x from unnest(v_cats) x;

  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'promo_campaign', v_id, v_owner,
    v_before,
    (select to_jsonb(c) from public.promo_campaigns c where c.id = v_id)
      || jsonb_build_object('shop_ids', to_jsonb(v_shops), 'category_ids', to_jsonb(v_cats)));
  return v_id;
end $$;

create function public.set_promo_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.promo_campaigns;
  v_me public.profiles;
begin
  select * into c from public.promo_campaigns where id = p_id for update;
  if c.id is null then
    perform private.fail('NOT_FOUND', 'campaign');
  end if;
  v_me := private.require_promo_owner(c.owner_shop_id);
  update public.promo_campaigns set is_active = coalesce(p_active, false), updated_at = now(), updated_by = v_me.user_id
  where id = c.id;
  perform private.audit(case when coalesce(p_active, false) then 'resume' else 'pause' end, 'promo_campaign', c.id,
    c.owner_shop_id, jsonb_build_object('is_active', c.is_active), jsonb_build_object('is_active', coalesce(p_active, false)));
end $$;

-- How often each campaign the caller can read was used, and what it gave away
-- at the shops whose sales the caller can see.
create function public.promo_usage()
returns table (campaign_id uuid, uses bigint, discount_paisa bigint)
language sql stable security definer set search_path = '' as $$
  select c.id,
    (select count(*) from public.sales s where s.promo_campaign_id = c.id),
    (select coalesce(sum(s.discount_paisa), 0)::bigint from public.sales s
      where s.promo_campaign_id = c.id and private.can_read_shop_private(s.shop_id))
  from public.promo_campaigns c
  where private.can_read_promo(c.id)
$$;

-- ---------------------------------------------------------------------------
-- Using a code
-- ---------------------------------------------------------------------------

-- The one rule for a code, shared by check_promo and create_sale.
create function private.promo_for(p_shop_id uuid, p_code text, p_customer_id uuid,
  p_price_type public.price_type, p_lock boolean)
returns public.promo_campaigns language plpgsql security definer set search_path = '' as $$
declare
  c public.promo_campaigns;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_today date := private.dhaka_date();
  v_used bigint;
begin
  if p_lock then
    -- Serialises uses of one campaign, so a use limit is never overshot.
    select * into c from public.promo_campaigns where code = v_code for update;
  else
    select * into c from public.promo_campaigns where code = v_code;
  end if;
  if c.id is null or not private.promo_covers(c.id, p_shop_id) then
    perform private.fail('PROMO_NOT_FOUND');
  end if;
  if not c.is_active then
    perform private.fail('PROMO_PAUSED');
  elsif c.starts_on > v_today then
    perform private.fail('PROMO_NOT_STARTED', 'date=' || c.starts_on);
  elsif c.ends_on is not null and c.ends_on < v_today then
    perform private.fail('PROMO_EXPIRED', 'date=' || c.ends_on);
  end if;
  if p_price_type is distinct from 'retail' then
    perform private.fail('PROMO_RETAIL_ONLY');
  end if;
  if c.max_uses is not null then
    select count(*) into v_used from public.sales where promo_campaign_id = c.id;
    if v_used >= c.max_uses then
      perform private.fail('PROMO_USED_UP');
    end if;
  end if;
  -- Walk-in customers are not counted: there is nobody to count.
  if c.once_per_customer and p_customer_id is not null
     and exists (select 1 from public.sales where promo_campaign_id = c.id and customer_id = p_customer_id) then
    perform private.fail('PROMO_ALREADY_USED');
  end if;
  return c;
end $$;

-- The discount on what the campaign applies to (p_eligible paisa).
create function private.promo_discount(c public.promo_campaigns, p_eligible bigint)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  v bigint;
begin
  if coalesce(p_eligible, 0) <= 0 then
    perform private.fail('PROMO_NOT_APPLICABLE');
  end if;
  if c.min_bill_paisa is not null and p_eligible < c.min_bill_paisa then
    perform private.fail('PROMO_MIN_BILL', 'min=' || c.min_bill_paisa);
  end if;
  if c.kind = 'percent' then
    v := floor(p_eligible::numeric * c.percent / 100)::bigint;
    if c.max_discount_paisa is not null then
      v := least(v, c.max_discount_paisa);
    end if;
  else
    v := least(c.amount_paisa, p_eligible);
  end if;
  if v <= 0 then
    perform private.fail('PROMO_NOT_APPLICABLE');
  end if;
  return v;
end $$;

-- Does a product count for this campaign? (Any product, or one of its categories.)
create function private.promo_includes(p_campaign_id uuid, p_category_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.promo_campaign_categories pc where pc.campaign_id = p_campaign_id)
      or exists (select 1 from public.promo_campaign_categories pc
                 where pc.campaign_id = p_campaign_id and pc.category_id = p_category_id)
$$;

-- The counter asks what a code takes off this cart before taking payment.
create function public.check_promo(p_shop_id uuid, p_code text, p_customer_id uuid,
  p_price_type public.price_type, p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.promo_campaigns;
  v_depot uuid := private.depot_id();
  v_eligible bigint;
  v_discount bigint;
begin
  perform private.require_counter(p_shop_id);
  if p_customer_id is not null
     and not exists (select 1 from public.customers where id = p_customer_id and shop_id = p_shop_id) then
    perform private.fail('NOT_FOUND', 'customer');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    p_items := '[]';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e
             where coalesce((e ->> 'qty')::numeric, 0) <= 0 or (e ->> 'qty')::numeric <> trunc((e ->> 'qty')::numeric)) then
    perform private.fail('INVALID_QTY');
  end if;
  c := private.promo_for(p_shop_id, p_code, p_customer_id, p_price_type, false);

  select coalesce(sum(p.retail_price_paisa * (e ->> 'qty')::bigint), 0) into v_eligible
  from jsonb_array_elements(p_items) e
  join public.products p on p.id = (e ->> 'product_id')::uuid and p.owner_shop_id in (v_depot, p_shop_id)
  where not coalesce((e ->> 'is_incentive')::boolean, false)
    and private.promo_includes(c.id, p.category_id);
  v_discount := private.promo_discount(c, v_eligible);

  return jsonb_build_object('campaign_id', c.id, 'code', c.code, 'name', c.name, 'kind', c.kind,
    'percent', c.percent, 'amount_paisa', c.amount_paisa, 'max_discount_paisa', c.max_discount_paisa,
    'min_bill_paisa', c.min_bill_paisa, 'eligible_paisa', v_eligible, 'discount_paisa', v_discount);
end $$;

-- ---------------------------------------------------------------------------
-- Selling: create_sale and checkout take a promo code
-- ---------------------------------------------------------------------------

drop function public.checkout(uuid, uuid, public.price_type, uuid, jsonb, jsonb, jsonb, uuid, text);
drop function public.create_sale(uuid, uuid, public.price_type, uuid, jsonb, jsonb, uuid, text);

create function public.create_sale(
  p_shop_id uuid, p_customer_id uuid, p_price_type public.price_type, p_approval_id uuid,
  p_items jsonb, p_payments jsonb, p_client_ref uuid default null, p_note text default null,
  p_promo_code text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_existing public.sales;
  v_customer public.customers;
  v_approval public.price_approvals;
  v_voucher public.vouchers;
  v_promo public.promo_campaigns;
  v_id uuid := gen_random_uuid();
  v_bill bigint;
  v_date date := private.dhaka_date();
  v_line record;
  v_product public.products;
  v_unit bigint;
  v_cost bigint;
  v_total bigint := 0;
  v_qty int := 0;
  v_eligible bigint := 0;
  v_discount bigint := 0;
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
        'total_paisa', v_existing.total_paisa, 'discount_paisa', v_existing.discount_paisa,
        'promo_code', v_existing.promo_code, 'duplicate', true);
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

  -- A code is checked (and its campaign locked) before stock is touched.
  if nullif(trim(coalesce(p_promo_code, '')), '') is not null then
    v_promo := private.promo_for(p_shop_id, p_promo_code, p_customer_id, p_price_type, true);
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

  -- The promo: work out the discount on what it applies to, then spread it over
  -- those lines by value. Each line gets the floor of its share; the paisa left
  -- over go one each to the lines with the largest remainders.
  if v_promo.id is not null then
    select coalesce(sum(si.line_total_paisa), 0) into v_eligible
    from public.sale_items si join public.products p on p.id = si.product_id
    where si.sale_id = v_id and not si.is_incentive and private.promo_includes(v_promo.id, p.category_id);
    v_discount := private.promo_discount(v_promo, v_eligible);

    with elig as (
      select si.id, si.line_total_paisa::numeric * v_discount as share
      from public.sale_items si join public.products p on p.id = si.product_id
      where si.sale_id = v_id and not si.is_incentive and private.promo_includes(v_promo.id, p.category_id)
    ), base as (
      select id, floor(share / v_eligible)::bigint as part, share - floor(share / v_eligible) * v_eligible as rem
      from elig
    ), ranked as (
      select id, part, row_number() over (order by rem desc, id) as rn, sum(part) over () as given
      from base
    )
    update public.sale_items si
    set discount_paisa = r.part + case when r.rn <= v_discount - r.given then 1 else 0 end,
        line_total_paisa = si.line_total_paisa - (r.part + case when r.rn <= v_discount - r.given then 1 else 0 end)
    from ranked r where si.id = r.id;

    v_total := v_total - v_discount;
  end if;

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

  update public.sales set total_paisa = v_total, items_qty = v_qty,
    promo_campaign_id = v_promo.id, promo_code = v_promo.code, discount_paisa = v_discount
  where id = v_id;
  if v_approval.id is not null then
    update public.price_approvals set used_at = now(), sale_id = v_id where id = v_approval.id;
  end if;

  perform private.audit('create', 'sale', v_id, p_shop_id, null, jsonb_build_object(
    'bill_no', v_bill, 'total_paisa', v_total, 'price_type', p_price_type, 'approved_by', v_approval.approved_by,
    'customer_id', p_customer_id, 'items', p_items, 'payments', p_payments,
    'promo_code', v_promo.code, 'discount_paisa', v_discount));

  return jsonb_build_object('id', v_id, 'bill_no', v_bill, 'total_paisa', v_total, 'change_paisa', v_change,
    'discount_paisa', v_discount, 'promo_code', v_promo.code, 'duplicate', false);
end $$;

create function public.checkout(
  p_shop_id uuid, p_customer_id uuid, p_price_type public.price_type, p_approval_id uuid,
  p_items jsonb, p_payments jsonb, p_account_payment jsonb default null,
  p_client_ref uuid default null, p_note text default null, p_promo_code text default null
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

  v_sale := public.create_sale(p_shop_id, p_customer_id, p_price_type, p_approval_id, p_items, p_payments,
    p_client_ref, p_note, p_promo_code);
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

-- ---------------------------------------------------------------------------
-- Returns give back what the customer paid for the line
-- ---------------------------------------------------------------------------

-- p_items: [{sale_item_id, qty, condition}]
create or replace function public.request_customer_return(
  p_sale_id uuid, p_items jsonb, p_refund_method text, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles;
  v_sale public.sales;
  v_id uuid;
  v_no bigint;
  v_line record;
  v_si public.sale_items;
  v_already int;
  v_already_paisa bigint;
  v_refund bigint;
  v_total bigint := 0;
begin
  select * into v_sale from public.sales where id = p_sale_id;
  if v_sale.id is null then
    perform private.fail('NOT_FOUND', 'sale');
  end if;
  v_me := private.require_counter(v_sale.shop_id);
  if private.rule_text('customer_returns_enabled', v_sale.shop_id) <> 'true' then
    perform private.fail('NOT_PERMITTED', 'customer returns are off');
  end if;
  if p_refund_method not in ('cash', 'due_reduction') then
    perform private.fail('INVALID_METHOD');
  end if;
  if p_refund_method = 'due_reduction' and v_sale.customer_id is null then
    perform private.fail('FLYING_CUSTOMER_NO_DUE');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform private.fail('NO_ITEMS');
  end if;
  perform 1 from public.sales where id = v_sale.id for update;

  v_no := private.next_no(v_sale.shop_id, 'customer_return');
  insert into public.customer_returns (id, return_no, shop_id, sale_id, customer_id, refund_method, note, requested_by, created_by)
  values (gen_random_uuid(), v_no, v_sale.shop_id, v_sale.id, v_sale.customer_id, p_refund_method, p_note, v_me.user_id, v_me.user_id)
  returning id into v_id;

  for v_line in
    select (e ->> 'sale_item_id')::uuid as sale_item_id, (e ->> 'qty')::int as qty, coalesce(e ->> 'condition', 'good') as condition
    from jsonb_array_elements(p_items) e
  loop
    select * into v_si from public.sale_items where id = v_line.sale_item_id and sale_id = v_sale.id;
    if v_si.id is null then
      perform private.fail('NOT_FOUND', 'sale item');
    end if;
    if v_line.condition not in ('good', 'damaged') then
      perform private.fail('INVALID_CONDITION');
    end if;
    select coalesce(sum(ri.qty), 0), coalesce(sum(ri.refund_paisa), 0) into v_already, v_already_paisa
    from public.customer_return_items ri join public.customer_returns r on r.id = ri.return_id
    where ri.sale_item_id = v_si.id and r.status in ('pending', 'approved');
    if v_line.qty is null or v_line.qty <= 0 or v_line.qty > v_si.qty - v_already then
      perform private.fail('INVALID_QTY', 'returnable=' || (v_si.qty - v_already));
    end if;
    -- Its share of what the line cost after any promo; the last units take
    -- whatever is left, so all returns of a line add up to its total exactly.
    if v_line.qty = v_si.qty - v_already then
      v_refund := greatest(v_si.line_total_paisa - v_already_paisa, 0);
    else
      v_refund := least(round(v_si.line_total_paisa::numeric * v_line.qty / v_si.qty)::bigint,
                        greatest(v_si.line_total_paisa - v_already_paisa, 0));
    end if;
    insert into public.customer_return_items (return_id, sale_item_id, product_id, qty, unit_price_paisa, unit_cost_paisa,
      condition, refund_paisa, created_by)
    values (v_id, v_si.id, v_si.product_id, v_line.qty, v_si.unit_price_paisa, v_si.unit_cost_paisa,
      v_line.condition, v_refund, v_me.user_id);
    v_total := v_total + v_refund;
  end loop;

  update public.customer_returns set refund_total_paisa = v_total where id = v_id;
  perform private.audit('request', 'customer_return', v_id, v_sale.shop_id, null,
    jsonb_build_object('return_no', v_no, 'refund_total_paisa', v_total, 'items', p_items));
  return jsonb_build_object('id', v_id, 'return_no', v_no, 'refund_total_paisa', v_total);
end $$;

-- ---------------------------------------------------------------------------
-- P&L: sales before discounts, then the promo discounts, then returns
-- ---------------------------------------------------------------------------

create or replace function public.shop_pnl(p_shop_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_shop public.shops;
  v_sales bigint;
  v_discounts bigint;
  v_cogs bigint;
  v_ret_sales bigint;
  v_ret_cost bigint;
  v_expenses bigint;
  v_vouchers bigint;
  v_gross bigint;
  v_net bigint;
  v_pct numeric;
  v_depot bigint;
begin
  select * into v_shop from public.shops where id = p_shop_id;
  if v_shop.id is null or v_shop.type = 'depot'
     or not (private.is_admin() and private.can_read_shop_private(p_shop_id)) then
    perform private.fail('NOT_PERMITTED');
  end if;

  -- line_total_paisa is after the promo discount.
  select coalesce(sum(line_total_paisa), 0), coalesce(sum(discount_paisa), 0), coalesce(sum(qty::bigint * unit_cost_paisa), 0)
  into v_sales, v_discounts, v_cogs
  from public.sale_items where shop_id = p_shop_id and business_date between p_from and p_to;

  select coalesce(sum(ri.refund_paisa), 0), coalesce(sum(ri.qty::bigint * ri.unit_cost_paisa), 0)
  into v_ret_sales, v_ret_cost
  from public.customer_return_items ri join public.customer_returns r on r.id = ri.return_id
  where r.shop_id = p_shop_id and r.status = 'approved' and r.decided_business_date between p_from and p_to;

  select coalesce(sum(amount_paisa), 0) into v_expenses
  from public.expenses where shop_id = p_shop_id and voided_at is null and spent_on between p_from and p_to;

  select coalesce(sum(amount_paisa), 0) into v_vouchers
  from public.sale_payments where shop_id = p_shop_id and method::text = 'voucher' and business_date between p_from and p_to;

  v_gross := (v_sales - v_ret_sales) - (v_cogs - v_ret_cost);
  v_net := v_gross - v_expenses - v_vouchers;

  if v_shop.type = 'partnership' then
    v_pct := (private.rule('partnership_profit_share_pct', p_shop_id) #>> '{}')::numeric;
    if v_pct is not null then
      v_depot := round(v_net * v_pct / 100)::bigint;
    end if;
  end if;

  return jsonb_build_object(
    'shop_type', v_shop.type,
    'sales_paisa', v_sales + v_discounts, 'discounts_paisa', v_discounts,
    'returns_paisa', v_ret_sales, 'net_sales_paisa', v_sales - v_ret_sales,
    'cogs_paisa', v_cogs - v_ret_cost, 'gross_profit_paisa', v_gross,
    'expenses_paisa', v_expenses, 'vouchers_paisa', v_vouchers, 'net_profit_paisa', v_net,
    'share_pct', v_pct, 'depot_share_paisa', v_depot,
    'partner_share_paisa', case when v_depot is null then null else v_net - v_depot end
  );
end $$;

-- ---------------------------------------------------------------------------
-- Grants: RPCs for signed-in users only; helpers for nobody
-- ---------------------------------------------------------------------------

revoke execute on function private.promo_covers(uuid, uuid), private.can_read_promo(uuid),
  private.require_promo_owner(uuid), private.promo_for(uuid, text, uuid, public.price_type, boolean),
  private.promo_discount(public.promo_campaigns, bigint), private.promo_includes(uuid, uuid)
  from public, anon;
-- The read policies call these as the signed-in user.
grant execute on function private.promo_covers(uuid, uuid), private.can_read_promo(uuid) to authenticated, service_role;
revoke execute on function
  public.save_promo_campaign(uuid, uuid, text, text, text, int, bigint, bigint, bigint, boolean, uuid[], uuid[], date, date, int, boolean, boolean),
  public.set_promo_active(uuid, boolean), public.promo_usage(), public.check_promo(uuid, text, uuid, public.price_type, jsonb),
  public.create_sale(uuid, uuid, public.price_type, uuid, jsonb, jsonb, uuid, text, text),
  public.checkout(uuid, uuid, public.price_type, uuid, jsonb, jsonb, jsonb, uuid, text, text)
  from public, anon;
grant execute on function
  public.save_promo_campaign(uuid, uuid, text, text, text, int, bigint, bigint, bigint, boolean, uuid[], uuid[], date, date, int, boolean, boolean),
  public.set_promo_active(uuid, boolean), public.promo_usage(), public.check_promo(uuid, text, uuid, public.price_type, jsonb),
  public.create_sale(uuid, uuid, public.price_type, uuid, jsonb, jsonb, uuid, text, text),
  public.checkout(uuid, uuid, public.price_type, uuid, jsonb, jsonb, jsonb, uuid, text, text)
  to authenticated, service_role;

notify pgrst, 'reload schema';
