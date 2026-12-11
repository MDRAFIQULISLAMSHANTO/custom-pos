-- Every state the app can be in, loaded once so each screen can be opened
-- against real data instead of being imagined: the four shut-out shops, and
-- at Sonapur and Feni one of everything that waits on somebody — a shortage,
-- a return, a stock count, a cash close, an overdue supplier bill.
--
-- Everything that an RPC can do goes through that RPC, exactly as the app
-- does it. Direct SQL appears only where no RPC can express it: a shop that
-- was closed for good, and the backdating that gives the ageing reports
-- something to age. Each of those is marked where it happens.

-- ---------------------------------------------------------------------------
-- Shops the depot has shut, or is about to
-- ---------------------------------------------------------------------------

insert into public.shops (id, type, name, code, address, phone, expires_at, is_active) values
  -- Both of these are stocked first and expired at the end of this file: a
  -- shop in grace or past it cannot be written to, which is the whole point.
  ('10000000-0000-4000-b000-000000000005', 'own_business', 'Begumganj Store', 'begumganj', 'Begumganj Bazar', '01711-000005', (current_date + 30)::timestamp at time zone 'Asia/Dhaka', true),
  ('10000000-0000-4000-b000-000000000006', 'own_business', 'Chatkhil Store', 'chatkhil', 'Chatkhil Bazar', '01711-000006', (current_date + 30)::timestamp at time zone 'Asia/Dhaka', true),
  -- Paid up until March, but paused below (shut for a while, days credited back).
  ('10000000-0000-4000-b000-000000000007', 'own_business', 'Senbag Store', 'senbag', 'Senbag Bazar', '01711-000007', (date '2027-03-31')::timestamp at time zone 'Asia/Dhaka', true),
  -- Closed for good. Not an expiry and not a pause: the switch is off.
  ('10000000-0000-4000-b000-000000000008', 'own_business', 'Hatiya Store', 'hatiya', 'Hatiya Bazar', '01711-000008', (date '2027-06-30')::timestamp at time zone 'Asia/Dhaka', false);

insert into public.profiles (user_id, shop_id, role, display_name, username, approval_pin_hash) values
  ('00000000-0000-4000-a000-000000000051', '10000000-0000-4000-b000-000000000005', 'shop_admin', 'Begumganj Admin', 'begumganjadmin', extensions.crypt('666666', extensions.gen_salt('bf'))),
  ('00000000-0000-4000-a000-000000000052', '10000000-0000-4000-b000-000000000005', 'staff', 'Shiuli', 'shiuli', null),
  ('00000000-0000-4000-a000-000000000061', '10000000-0000-4000-b000-000000000006', 'shop_admin', 'Chatkhil Admin', 'chatkhiladmin', extensions.crypt('777777', extensions.gen_salt('bf'))),
  ('00000000-0000-4000-a000-000000000062', '10000000-0000-4000-b000-000000000006', 'staff', 'Mizan', 'mizan', null),
  ('00000000-0000-4000-a000-000000000071', '10000000-0000-4000-b000-000000000007', 'shop_admin', 'Senbag Admin', 'senbagadmin', extensions.crypt('888888', extensions.gen_salt('bf'))),
  ('00000000-0000-4000-a000-000000000072', '10000000-0000-4000-b000-000000000007', 'staff', 'Shahin', 'shahin', null),
  ('00000000-0000-4000-a000-000000000081', '10000000-0000-4000-b000-000000000008', 'shop_admin', 'Hatiya Admin', 'hatiyaadmin', extensions.crypt('999999', extensions.gen_salt('bf'))),
  ('00000000-0000-4000-a000-000000000082', '10000000-0000-4000-b000-000000000008', 'staff', 'Rupali', 'rupali', null);

do $$
declare
  v_depot uuid := '10000000-0000-4000-b000-000000000000';
  v_sonapur uuid := '10000000-0000-4000-b000-000000000001';
  v_feni uuid := '10000000-0000-4000-b000-000000000002';
  v_kabirhat uuid := '10000000-0000-4000-b000-000000000003';
  v_begumganj uuid := '10000000-0000-4000-b000-000000000005';
  v_chatkhil uuid := '10000000-0000-4000-b000-000000000006';
  v_senbag uuid := '10000000-0000-4000-b000-000000000007';
  v_admin uuid := '00000000-0000-4000-a000-000000000001';
  v_sadmin uuid := '00000000-0000-4000-a000-000000000011';
  v_rahim uuid := '00000000-0000-4000-a000-000000000012';
  v_karim uuid := '00000000-0000-4000-a000-000000000013';
  v_fadmin uuid := '00000000-0000-4000-a000-000000000021';
  v_jamal uuid := '00000000-0000-4000-a000-000000000022';
  p_bread uuid; p_egg uuid; p_bag uuid;
  p_oil uuid; p_rice uuid; p_sugar uuid; p_salt uuid; p_soap uuid; p_tea uuid; p_milk uuid;
  v_inv jsonb; v_id uuid; v_sale jsonb; v_ret jsonb; v_sup jsonb; v_sup2 jsonb; v_sup3 jsonb;
  v_cust uuid; v_item record; v_count uuid; v_sess uuid;
begin
  select id into p_oil from public.products where name = 'Soybean Oil 1L';
  select id into p_rice from public.products where name = 'Miniket Rice 5kg';
  select id into p_sugar from public.products where name = 'Sugar 1kg';
  select id into p_salt from public.products where name = 'Iodized Salt 1kg';
  select id into p_soap from public.products where name = 'Laundry Soap';
  select id into p_tea from public.products where name = 'Tea Leaves 400g';
  select id into p_milk from public.products where name = 'Milk Powder 500g';

  perform set_config('request.jwt.claim.sub', v_admin::text, false);

  -- The default reorder level of 100 is the depot's number: the depot holds
  -- hundreds of each line. A shop holds tens, so without a level of its own
  -- every product it stocks reads as low and the low-stock list says nothing.
  -- 20 is roughly half a delivery, which is when a shop would reorder.
  perform public.set_business_rule('default_reorder_level', v_sonapur, '20');
  perform public.set_business_rule('default_reorder_level', v_feni, '20');
  perform public.set_business_rule('default_reorder_level', v_kabirhat, '20');
  perform public.set_business_rule('default_reorder_level', v_begumganj, '20');
  perform public.set_business_rule('default_reorder_level', v_chatkhil, '20');

  -- -------------------------------------------------------------------------
  -- Paused, with the pause on the record the way the depot would leave it
  -- -------------------------------------------------------------------------
  perform public.pause_subscription(v_senbag, 'Shut for Ramadan, starting again after Eid');

  -- Begumganj and Chatkhil are stocked before they lapse, so the grace and
  -- locked screens sit on top of a real shop rather than an empty one.
  v_inv := public.create_depot_invoice(v_begumganj,
    jsonb_build_array(jsonb_build_object('product_id', p_oil, 'qty', 20),
                      jsonb_build_object('product_id', p_rice, 'qty', 15)), 'Opening stock');
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000051'::text, false);
  perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  v_inv := public.create_depot_invoice(v_chatkhil,
    jsonb_build_array(jsonb_build_object('product_id', p_sugar, 'qty', 18),
                      jsonb_build_object('product_id', p_soap, 'qty', 40)), 'Opening stock');
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000061'::text, false);
  perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

  -- -------------------------------------------------------------------------
  -- An invoice that arrived short, and the shortage still open
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  v_inv := public.create_depot_invoice(v_sonapur,
    jsonb_build_array(jsonb_build_object('product_id', p_tea, 'qty', 24),
                      jsonb_build_object('product_id', p_milk, 'qty', 8)), 'Weekly top-up');
  perform set_config('request.jwt.claim.sub', v_sadmin::text, false);
  -- Four boxes of tea never turned up.
  perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid,
    (select jsonb_agg(jsonb_build_object('item_id', i.id, 'received_qty',
       case when i.product_id = p_tea then 20 else i.qty end))
     from public.depot_invoice_items i where i.invoice_id = (v_inv ->> 'id')::uuid));

  -- A second one at Feni, where the depot has already settled the shortage.
  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  v_inv := public.create_depot_invoice(v_feni,
    jsonb_build_array(jsonb_build_object('product_id', p_sugar, 'qty', 20)), 'Weekly top-up');
  perform set_config('request.jwt.claim.sub', v_fadmin::text, false);
  perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid,
    (select jsonb_agg(jsonb_build_object('item_id', i.id, 'received_qty', 17))
     from public.depot_invoice_items i where i.invoice_id = (v_inv ->> 'id')::uuid));
  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  perform public.resolve_shortage(
    (select s.id from public.invoice_shortages s
     join public.depot_invoice_items i on i.id = s.invoice_item_id
     where i.invoice_id = (v_inv ->> 'id')::uuid limit 1),
    'write_off', 'Written off, credited on the next invoice');

  -- -------------------------------------------------------------------------
  -- Customer returns: one waiting, one allowed, one turned down
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_rahim::text, false);
  v_sale := public.create_sale(v_sonapur, null, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'qty', 4)),
    jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 14000, 'cash_received_paisa', 14000)));
  perform public.request_customer_return((v_sale ->> 'id')::uuid,
    (select jsonb_build_array(jsonb_build_object('sale_item_id', si.id, 'qty', 1, 'condition', 'good'))
     from public.sale_items si where si.sale_id = (v_sale ->> 'id')::uuid limit 1),
    'cash', 'Wrapper torn');

  v_sale := public.create_sale(v_sonapur, null, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', p_salt, 'qty', 3)),
    jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 13500, 'cash_received_paisa', 15000)));
  v_id := (public.request_customer_return((v_sale ->> 'id')::uuid,
    (select jsonb_build_array(jsonb_build_object('sale_item_id', si.id, 'qty', 1, 'condition', 'good'))
     from public.sale_items si where si.sale_id = (v_sale ->> 'id')::uuid limit 1),
    'cash', 'Wrong size') ->> 'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_sadmin::text, false);
  perform public.decide_customer_return(v_id, true, 'Fine, take it back');

  perform set_config('request.jwt.claim.sub', v_rahim::text, false);
  v_sale := public.create_sale(v_sonapur, null, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', p_sugar, 'qty', 2)),
    jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 27000, 'cash_received_paisa', 30000)));
  v_id := (public.request_customer_return((v_sale ->> 'id')::uuid,
    (select jsonb_build_array(jsonb_build_object('sale_item_id', si.id, 'qty', 2, 'condition', 'good'))
     from public.sale_items si where si.sale_id = (v_sale ->> 'id')::uuid limit 1),
    'cash', 'Changed their mind') ->> 'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_sadmin::text, false);
  perform public.decide_customer_return(v_id, false, 'Bag already opened');

  -- -------------------------------------------------------------------------
  -- Returns to the depot: one waiting for inspection, one inspected
  -- -------------------------------------------------------------------------
  perform public.create_shop_return(v_sonapur,
    jsonb_build_array(jsonb_build_object('product_id', p_rice, 'qty', 2, 'condition', 'damaged')), 'Torn sacks');
  v_ret := public.create_shop_return(v_sonapur,
    jsonb_build_array(jsonb_build_object('product_id', p_oil, 'qty', 3, 'condition', 'good')), 'Leaking bottles');
  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  -- Two bottles are fine, one is not: the depot restocks what it can.
  perform public.inspect_return((v_ret ->> 'id')::uuid,
    (select jsonb_build_array(jsonb_build_object('item_id', ri.id, 'restock_qty', 2, 'damaged_qty', 1))
     from public.shop_return_items ri where ri.return_id = (v_ret ->> 'id')::uuid limit 1));

  -- The depot sends its own damaged stock back to the company.
  perform public.create_company_return('National Foods Ltd.',
    jsonb_build_array(jsonb_build_object('product_id', p_oil, 'qty', 1)), 'Leaked in transit');

  -- -------------------------------------------------------------------------
  -- Damaged at the shop
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_sadmin::text, false);
  perform public.mark_damaged(v_sonapur, p_oil, 2, 'Dropped at the counter');
  perform public.mark_damaged(v_sonapur, p_salt, 5, 'Soaked in the rain');

  -- -------------------------------------------------------------------------
  -- Stock counts: one being counted, one waiting on the depot, one settled
  -- -------------------------------------------------------------------------
  v_count := public.start_stock_count(v_sonapur, 'Monthly count');
  perform public.set_count_item(v_count, p_oil, 30);
  perform public.set_count_item(v_count, p_rice, 25);

  -- Feni is a partnership, so only the depot may count it: that is the rule,
  -- and it is worth having one shop here that shows it.
  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  -- Settled first: a shop may only have one count open at a time.
  v_count := public.start_stock_count(v_feni, 'Spot check on tea');
  perform public.set_count_item(v_count, p_tea, 39);
  perform public.submit_stock_count(v_count);
  perform public.decide_stock_count(v_count, true, 'One box short, written off');

  -- And one still waiting on a decision.
  v_count := public.start_stock_count(v_feni, 'Monthly count');
  perform public.set_count_item(v_count, p_sugar, 31);
  perform public.set_count_item(v_count, p_salt, 38);
  perform public.submit_stock_count(v_count);

  -- -------------------------------------------------------------------------
  -- Cash: a day closed with a shortfall, a day closed clean, a shift open now
  -- -------------------------------------------------------------------------
  -- Karim sold today and went home without counting: the drawer is still
  -- open, which is what the counting screen is for.
  perform set_config('request.jwt.claim.sub', v_karim::text, false);
  v_sess := public.start_session();
  perform public.create_sale(v_sonapur, null, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', p_rice, 'qty', 1)),
    jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 38000, 'cash_received_paisa', 40000)));
  perform public.end_session(v_sess);

  -- Rahim counted his and came up 50 taka short, so the variance has something
  -- to show. His shift is left open: he is still on the counter.
  perform set_config('request.jwt.claim.sub', v_rahim::text, false);
  v_sess := public.start_session();
  perform public.submit_cash_close(v_sonapur, 95500, 'Counted twice, still short');

  -- -------------------------------------------------------------------------
  -- Customers: one inside their limit, one over it, one paid off
  -- -------------------------------------------------------------------------
  select id into v_cust from public.customers where shop_id = v_sonapur and name = 'Rina Akter';
  perform public.create_sale(v_sonapur, v_cust, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', p_milk, 'qty', 2)),
    jsonb_build_array(jsonb_build_object('method', 'due', 'amount_paisa', 84000)));

  perform set_config('request.jwt.claim.sub', v_sadmin::text, false);
  v_cust := public.upsert_customer(null, v_sonapur, 'Jashim Mia', '01811000003', 'Sonapur', 200000, true);
  perform set_config('request.jwt.claim.sub', v_rahim::text, false);
  perform public.create_sale(v_sonapur, v_cust, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', p_rice, 'qty', 4)),
    jsonb_build_array(jsonb_build_object('method', 'due', 'amount_paisa', 152000)));
  perform public.record_customer_payment(v_cust, 'bkash', 52000, 'BK-SEED-2');

  -- -------------------------------------------------------------------------
  -- Suppliers at Sonapur: not due yet, overdue, and settled
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_sadmin::text, false);
  v_sup := public.save_supplier(v_sonapur, 'Noakhali Wholesale', '01811900001', 'Maijdee', 30, 'Dry goods');
  v_sup2 := public.save_supplier(v_sonapur, 'Bazar Fresh Supply', '01811900002', 'Sonapur', 7, 'Daily bread and eggs');
  v_sup3 := public.save_supplier(v_sonapur, 'Hossain Brothers', '01811900003', 'Chowmuhani', 15, 'Packaging');

  -- A shop buys its OWN products from its own suppliers; depot stock arrives
  -- on an invoice instead. So Sonapur needs a few lines of its own.
  p_bread := public.upsert_product(null, v_sonapur, 'Bakery Bread 400g', null, 'pcs', 4000, 4800, 5500, 12, true);
  p_egg := public.upsert_product(null, v_sonapur, 'Farm Eggs (dozen)', null, 'pcs', 13000, 14500, 16000, 10, true);
  p_bag := public.upsert_product(null, v_sonapur, 'Carry Bags (100)', null, 'pcs', 9000, 10000, 11000, 5, true);

  perform public.create_purchase(v_sonapur, 'Noakhali Wholesale', 'NW-5567',
    jsonb_build_array(jsonb_build_object('product_id', p_bag, 'qty', 40, 'unit_cost_paisa', 9000)), 'Monthly order');
  perform public.create_purchase(v_sonapur, 'Bazar Fresh Supply', 'BF-201',
    jsonb_build_array(jsonb_build_object('product_id', p_egg, 'qty', 24, 'unit_cost_paisa', 13000)), 'Weekly order');
  perform public.create_purchase(v_sonapur, 'Hossain Brothers', 'HB-88',
    jsonb_build_array(jsonb_build_object('product_id', p_bread, 'qty', 50, 'unit_cost_paisa', 4000)), 'Daily bread');
  perform public.record_supplier_payment((v_sup3 ->> 'id')::uuid, 'cash', 140000, 'CASH-SEED-1', null, 'Paid on delivery');

  -- A statement that does not agree with the books.
  perform public.save_statement_check(v_sonapur, current_date - 1, 'bkash', 61000);

  -- -------------------------------------------------------------------------
  -- Money owed to the depot, aged
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  perform public.record_shop_payment(v_feni, 'cash', 200000, 'TX-SEED-2', null, 'Part payment');
  perform public.record_ledger_adjustment(v_kabirhat, 45000, 'Delivery charge, Nov');

  -- Last, now that both are stocked: Begumganj slips into grace, Chatkhil
  -- past it. Nothing may be written to either after this point.
  perform set_config('request.jwt.claim.sub', v_admin::text, false);
  perform public.set_shop_expiry(v_begumganj, current_date - 1);
  perform public.set_shop_expiry(v_chatkhil, current_date - 10);

  perform set_config('request.jwt.claim.sub', '', false);
end $$;

-- ---------------------------------------------------------------------------
-- Backdating. No RPC can place a row in the past, and without rows in the past
-- the ageing reports have nothing to age: every bucket would read zero and the
-- screens would look broken rather than empty.
--
-- Both ledgers are append-only, and the trigger that makes them so is doing
-- its job by refusing this. It is switched off for these four statements and
-- straight back on, which is why they are gathered here rather than spread
-- through the file. Nothing outside a seed may do this.
-- ---------------------------------------------------------------------------

alter table public.shop_ledger_entries disable trigger shop_ledger_immutable;
alter table public.supplier_ledger_entries disable trigger supplier_ledger_immutable;

-- The depot's dues, spread across the ageing buckets.
update public.shop_ledger_entries set due_date = private.dhaka_date() - 75, entry_at = now() - interval '105 days'
where shop_id = '10000000-0000-4000-b000-000000000001' and type = 'invoice'
  and id = (select id from public.shop_ledger_entries where shop_id = '10000000-0000-4000-b000-000000000001' and type = 'invoice' order by seq limit 1);

update public.shop_ledger_entries set due_date = private.dhaka_date() - 40, entry_at = now() - interval '70 days'
where shop_id = '10000000-0000-4000-b000-000000000002' and type = 'invoice'
  and id = (select id from public.shop_ledger_entries where shop_id = '10000000-0000-4000-b000-000000000002' and type = 'invoice' order by seq limit 1);

update public.shop_ledger_entries set due_date = private.dhaka_date() - 12
where shop_id = '10000000-0000-4000-b000-000000000003' and type = 'adjustment';

-- One supplier bill run past its terms, one still inside them.
update public.supplier_ledger_entries set due_date = private.dhaka_date() - 9, entry_at = now() - interval '16 days'
where type = 'purchase'
  and supplier_id = (select id from public.suppliers where name = 'Bazar Fresh Supply');

-- A subscription that has been renewed month after month, so the history reads
-- like a shop that has been with the depot a while.
insert into public.subscription_renewals
  (shop_id, plan, amount_paisa, period_from, period_to, previous_expires_at, new_expires_at,
   renewed_by, created_at, created_by)
select '10000000-0000-4000-b000-000000000001', 'monthly', 150000,
       (date '2027-12-31' - (30 * n)), (date '2027-12-31' - (30 * (n - 1))),
       (date '2027-12-31' - (30 * n))::timestamptz, (date '2027-12-31' - (30 * (n - 1)))::timestamptz,
       '00000000-0000-4000-a000-000000000001', now() - make_interval(days => 30 * n),
       '00000000-0000-4000-a000-000000000001'
from generate_series(1, 6) as n;

alter table public.shop_ledger_entries enable trigger shop_ledger_immutable;
alter table public.supplier_ledger_entries enable trigger supplier_ledger_immutable;
