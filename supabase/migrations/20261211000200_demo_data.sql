-- Demo data: load, reset, remove, and go live.
--
-- The demo world is every shop but the depot, and everything any shop or the
-- depot has done. While the global rule demo_mode is true, the depot admin may
-- load it, wipe it, or wipe and reload it from Settings. "Go live" wipes it and
-- turns demo_mode off for good: after that every function here refuses with
-- DEMO_MODE_OFF, so real data can never be reset.
--
-- The wipe is TRUNCATE. Row triggers that make stock movements and ledgers
-- append-only do not fire on TRUNCATE, which is the point: a correction to a
-- real row is still a new row (rule 2); this only ever empties the whole
-- demo world at once, and only before the business goes live.
--
-- private.demo_seed() is generated from supabase/seed/*.sql by
-- .superpowers tooling at authoring time; the seed files now just call it.

insert into public.business_rules (key, value) values ('demo_mode', 'true')
on conflict (key, shop_id) do nothing;

create function private.demo_user(p_id uuid, p_email text, p_password text)
returns void language plpgsql security definer set search_path = '' as $fn$
begin
  if exists (select 1 from auth.users u where u.id = p_id) then return; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text, jsonb_build_object('sub', p_id::text, 'email', p_email),
    'email', now(), now(), now());
end $fn$;

create function private.demo_seed()
returns void language plpgsql security definer set search_path = '' as $seed$
begin
  perform private.demo_user('00000000-0000-4000-a000-000000000001', 'admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000011', 'sonapur.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000012', 'rahim@sonapur.pos.local', '123456');
  perform private.demo_user('00000000-0000-4000-a000-000000000013', 'karim@sonapur.pos.local', '234567');
  perform private.demo_user('00000000-0000-4000-a000-000000000021', 'feni.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000022', 'jamal@feni.pos.local', '123456');
  perform private.demo_user('00000000-0000-4000-a000-000000000023', 'kamal@feni.pos.local', '234567');
  perform private.demo_user('00000000-0000-4000-a000-000000000031', 'kabirhat.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000032', 'nasir@kabirhat.pos.local', '123456');
  perform private.demo_user('00000000-0000-4000-a000-000000000041', 'companiganj.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000042', 'babul@companiganj.pos.local', '123456');
  perform private.demo_user('00000000-0000-4000-a000-000000000051', 'begumganj.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000052', 'shiuli@begumganj.pos.local', '123456');
  perform private.demo_user('00000000-0000-4000-a000-000000000061', 'chatkhil.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000062', 'mizan@chatkhil.pos.local', '123456');
  perform private.demo_user('00000000-0000-4000-a000-000000000071', 'senbag.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000072', 'shahin@senbag.pos.local', '123456');
  perform private.demo_user('00000000-0000-4000-a000-000000000081', 'hatiya.admin@moonstar.test', 'Admin@1234');
  perform private.demo_user('00000000-0000-4000-a000-000000000082', 'rupali@hatiya.pos.local', '123456');

  -- Demo data for local testing. Every stock and money change goes through the
  -- same RPCs the app uses, acting as the seeded users.

  insert into public.shops (id, type, name, code, address, phone, expires_at) values
    ('10000000-0000-4000-b000-000000000000', 'depot', 'Moon Star''s Traders', 'depot', 'Maijdee, Noakhali', '01700-000000', null)
    on conflict (id) do nothing;
  insert into public.shops (id, type, name, code, address, phone, expires_at) values
    ('10000000-0000-4000-b000-000000000001', 'own_business', 'Sonapur Store', 'sonapur', 'Sonapur Bazar', '01711-000001', (date '2027-12-31')::timestamp at time zone 'Asia/Dhaka'),
    ('10000000-0000-4000-b000-000000000002', 'partnership', 'Feni Traders', 'feni', 'Feni Sadar', '01711-000002', null),
    ('10000000-0000-4000-b000-000000000003', 'own_business', 'Kabirhat Store', 'kabirhat', 'Kabirhat Bazar', '01711-000003', (current_date + 5)::timestamp at time zone 'Asia/Dhaka'),
    ('10000000-0000-4000-b000-000000000004', 'partnership', 'Companiganj Traders', 'companiganj', 'Companiganj', '01711-000004', null);

  insert into public.profiles (user_id, shop_id, role, display_name, username, approval_pin_hash) values
    ('00000000-0000-4000-a000-000000000001', '10000000-0000-4000-b000-000000000000', 'depot_admin', 'Depot Admin', 'admin', extensions.crypt('111111', extensions.gen_salt('bf')))
    on conflict (user_id) do nothing;
  insert into public.profiles (user_id, shop_id, role, display_name, username, approval_pin_hash) values
    ('00000000-0000-4000-a000-000000000011', '10000000-0000-4000-b000-000000000001', 'shop_admin', 'Sonapur Admin', 'sonapuradmin', extensions.crypt('222222', extensions.gen_salt('bf'))),
    ('00000000-0000-4000-a000-000000000012', '10000000-0000-4000-b000-000000000001', 'staff', 'Rahim', 'rahim', null),
    ('00000000-0000-4000-a000-000000000013', '10000000-0000-4000-b000-000000000001', 'staff', 'Karim', 'karim', null),
    ('00000000-0000-4000-a000-000000000021', '10000000-0000-4000-b000-000000000002', 'shop_admin', 'Feni Admin', 'feniadmin', extensions.crypt('333333', extensions.gen_salt('bf'))),
    ('00000000-0000-4000-a000-000000000022', '10000000-0000-4000-b000-000000000002', 'staff', 'Jamal', 'jamal', null),
    ('00000000-0000-4000-a000-000000000023', '10000000-0000-4000-b000-000000000002', 'staff', 'Kamal', 'kamal', null),
    ('00000000-0000-4000-a000-000000000031', '10000000-0000-4000-b000-000000000003', 'shop_admin', 'Kabirhat Admin', 'kabirhatadmin', extensions.crypt('444444', extensions.gen_salt('bf'))),
    ('00000000-0000-4000-a000-000000000032', '10000000-0000-4000-b000-000000000003', 'staff', 'Nasir', 'nasir', null),
    ('00000000-0000-4000-a000-000000000041', '10000000-0000-4000-b000-000000000004', 'shop_admin', 'Companiganj Admin', 'companiganjadmin', extensions.crypt('555555', extensions.gen_salt('bf'))),
    ('00000000-0000-4000-a000-000000000042', '10000000-0000-4000-b000-000000000004', 'staff', 'Babul', 'babul', null);

  -- D1 answered for Feni only (40% to the depot), so both P&L states can be tested.
  insert into public.business_rules (key, shop_id, value) values
    ('partnership_profit_share_pct', '10000000-0000-4000-b000-000000000002', '40');

  declare
    v_depot uuid := '10000000-0000-4000-b000-000000000000';
    v_sonapur uuid := '10000000-0000-4000-b000-000000000001';
    v_feni uuid := '10000000-0000-4000-b000-000000000002';
    v_kabirhat uuid := '10000000-0000-4000-b000-000000000003';
    v_items jsonb := '[]';
    v_inv jsonb;
    v_p record;
    v_ids uuid[] := '{}';
    v_id uuid;
    v_cust uuid;
  begin
    -- Depot admin: products and a company purchase.
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);
    for v_p in select * from (values
      ('Soybean Oil 1L', '8901000000011', 16500, 17500, 18500, 500),
      ('Soybean Oil 5L', '8901000000028', 80000, 83000, 87000, 300),
      ('Miniket Rice 5kg', '8901000000035', 34000, 36000, 38000, 400),
      ('Red Lentils 1kg', '8901000000042', 10500, 11500, 12500, 400),
      ('Sugar 1kg', '8901000000059', 11800, 12500, 13500, 500),
      ('Iodized Salt 1kg', '8901000000066', 3600, 4000, 4500, 600),
      ('Wheat Flour 2kg', '8901000000073', 12000, 13000, 14000, 300),
      ('Tea Leaves 400g', '8901000000080', 19000, 20500, 22000, 250),
      ('Milk Powder 500g', '8901000000097', 38000, 40000, 42000, 90),
      ('Laundry Soap', '8901000000103', 2800, 3200, 3500, 800),
      ('Bath Soap 100g', '8901000000110', 4500, 5000, 5500, 800),
      ('Gift Mug (promo)', '8901000000127', 6000, 6000, 8000, 200)
    ) as t (name, barcode, purchase, wholesale, retail, qty) loop
      v_id := public.upsert_product(null, v_depot, v_p.name, v_p.barcode, 'pcs', v_p.purchase::bigint,
        v_p.wholesale::bigint, v_p.retail::bigint, null, true);
      v_ids := v_ids || v_id;
      v_items := v_items || jsonb_build_object('product_id', v_id, 'qty', v_p.qty, 'unit_cost_paisa', v_p.purchase);
    end loop;
    perform public.create_purchase(v_depot, 'National Foods Ltd.', 'NF-2026-1201', v_items, 'Opening company purchase');

    -- Invoices to Sonapur (on arrival) and Feni (partnership, after sale).
    v_items := '[]';
    for i in 1 .. 12 loop
      v_items := v_items || jsonb_build_object('product_id', v_ids[i], 'qty', case when i = 12 then 20 else 40 end);
    end loop;
    v_inv := public.create_depot_invoice(v_sonapur, v_items, 'Opening stock for Sonapur');
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000011', true);
    perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);
    v_inv := public.create_depot_invoice(v_feni, v_items, 'Opening stock for Feni');
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000021', true);
    perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

    -- One invoice left waiting at Kabirhat so the receive flow can be tried.
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);
    perform public.create_depot_invoice(v_kabirhat,
      jsonb_build_array(jsonb_build_object('product_id', v_ids[1], 'qty', 30), jsonb_build_object('product_id', v_ids[5], 'qty', 30)),
      'Waiting for receipt');
    perform public.record_shop_payment(v_sonapur, 'bkash', 500000, 'TX-SEED-1', null, 'Part payment');

    -- Customers.
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000011', true);
    v_cust := public.upsert_customer(null, v_sonapur, 'Abdul Hamid', '01811000001', 'Sonapur', 500000, true);
    perform public.upsert_customer(null, v_sonapur, 'Rina Akter', '01811000002', 'Sonapur', null, true);
    perform public.save_expense(null, v_sonapur, 'Electricity', 120000, current_date, 'Monthly bill');

    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000021', true);
    perform public.upsert_customer(null, v_feni, 'Selim Uddin', '01911000001', 'Feni', 300000, true);
    perform public.save_expense(null, v_feni, 'Rent', 500000, current_date, 'Shop rent');

    -- A couple of bills at Sonapur by Rahim.
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000012', true);
    perform public.create_sale(v_sonapur, null, 'retail', null,
      jsonb_build_array(jsonb_build_object('product_id', v_ids[1], 'qty', 2), jsonb_build_object('product_id', v_ids[5], 'qty', 1)),
      jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 50500, 'cash_received_paisa', 60000)));
    perform public.create_sale(v_sonapur, v_cust, 'retail', null,
      jsonb_build_array(jsonb_build_object('product_id', v_ids[3], 'qty', 1), jsonb_build_object('product_id', v_ids[12], 'qty', 1, 'is_incentive', true)),
      jsonb_build_array(jsonb_build_object('method', 'bkash', 'amount_paisa', 20000, 'reference', 'BK1'),
                        jsonb_build_object('method', 'due', 'amount_paisa', 18000)));

    perform set_config('request.jwt.claim.sub', '', true);
  end;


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

    perform set_config('request.jwt.claim.sub', v_admin::text, true);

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
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000051'::text, true);
    perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    v_inv := public.create_depot_invoice(v_chatkhil,
      jsonb_build_array(jsonb_build_object('product_id', p_sugar, 'qty', 18),
                        jsonb_build_object('product_id', p_soap, 'qty', 40)), 'Opening stock');
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000061'::text, true);
    perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

    -- -------------------------------------------------------------------------
    -- An invoice that arrived short, and the shortage still open
    -- -------------------------------------------------------------------------
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    v_inv := public.create_depot_invoice(v_sonapur,
      jsonb_build_array(jsonb_build_object('product_id', p_tea, 'qty', 24),
                        jsonb_build_object('product_id', p_milk, 'qty', 8)), 'Weekly top-up');
    perform set_config('request.jwt.claim.sub', v_sadmin::text, true);
    -- Four boxes of tea never turned up.
    perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid,
      (select jsonb_agg(jsonb_build_object('item_id', i.id, 'received_qty',
         case when i.product_id = p_tea then 20 else i.qty end))
       from public.depot_invoice_items i where i.invoice_id = (v_inv ->> 'id')::uuid));

    -- A second one at Feni, where the depot has already settled the shortage.
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    v_inv := public.create_depot_invoice(v_feni,
      jsonb_build_array(jsonb_build_object('product_id', p_sugar, 'qty', 20)), 'Weekly top-up');
    perform set_config('request.jwt.claim.sub', v_fadmin::text, true);
    perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid,
      (select jsonb_agg(jsonb_build_object('item_id', i.id, 'received_qty', 17))
       from public.depot_invoice_items i where i.invoice_id = (v_inv ->> 'id')::uuid));
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    perform public.resolve_shortage(
      (select s.id from public.invoice_shortages s
       join public.depot_invoice_items i on i.id = s.invoice_item_id
       where i.invoice_id = (v_inv ->> 'id')::uuid limit 1),
      'write_off', 'Written off, credited on the next invoice');

    -- -------------------------------------------------------------------------
    -- Customer returns: one waiting, one allowed, one turned down
    -- -------------------------------------------------------------------------
    perform set_config('request.jwt.claim.sub', v_rahim::text, true);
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
    perform set_config('request.jwt.claim.sub', v_sadmin::text, true);
    perform public.decide_customer_return(v_id, true, 'Fine, take it back');

    perform set_config('request.jwt.claim.sub', v_rahim::text, true);
    v_sale := public.create_sale(v_sonapur, null, 'retail', null,
      jsonb_build_array(jsonb_build_object('product_id', p_sugar, 'qty', 2)),
      jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 27000, 'cash_received_paisa', 30000)));
    v_id := (public.request_customer_return((v_sale ->> 'id')::uuid,
      (select jsonb_build_array(jsonb_build_object('sale_item_id', si.id, 'qty', 2, 'condition', 'good'))
       from public.sale_items si where si.sale_id = (v_sale ->> 'id')::uuid limit 1),
      'cash', 'Changed their mind') ->> 'id')::uuid;
    perform set_config('request.jwt.claim.sub', v_sadmin::text, true);
    perform public.decide_customer_return(v_id, false, 'Bag already opened');

    -- -------------------------------------------------------------------------
    -- Returns to the depot: one waiting for inspection, one inspected
    -- -------------------------------------------------------------------------
    perform public.create_shop_return(v_sonapur,
      jsonb_build_array(jsonb_build_object('product_id', p_rice, 'qty', 2, 'condition', 'damaged')), 'Torn sacks');
    v_ret := public.create_shop_return(v_sonapur,
      jsonb_build_array(jsonb_build_object('product_id', p_oil, 'qty', 3, 'condition', 'good')), 'Leaking bottles');
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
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
    perform set_config('request.jwt.claim.sub', v_sadmin::text, true);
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
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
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
    perform set_config('request.jwt.claim.sub', v_karim::text, true);
    v_sess := public.start_session();
    perform public.create_sale(v_sonapur, null, 'retail', null,
      jsonb_build_array(jsonb_build_object('product_id', p_rice, 'qty', 1)),
      jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 38000, 'cash_received_paisa', 40000)));
    perform public.end_session(v_sess);

    -- Rahim counted his and came up 50 taka short, so the variance has something
    -- to show. His shift is left open: he is still on the counter.
    perform set_config('request.jwt.claim.sub', v_rahim::text, true);
    v_sess := public.start_session();
    perform public.submit_cash_close(v_sonapur, 95500, 'Counted twice, still short');

    -- -------------------------------------------------------------------------
    -- Customers: one inside their limit, one over it, one paid off
    -- -------------------------------------------------------------------------
    select id into v_cust from public.customers where shop_id = v_sonapur and name = 'Rina Akter';
    perform public.create_sale(v_sonapur, v_cust, 'retail', null,
      jsonb_build_array(jsonb_build_object('product_id', p_milk, 'qty', 2)),
      jsonb_build_array(jsonb_build_object('method', 'due', 'amount_paisa', 84000)));

    perform set_config('request.jwt.claim.sub', v_sadmin::text, true);
    v_cust := public.upsert_customer(null, v_sonapur, 'Jashim Mia', '01811000003', 'Sonapur', 200000, true);
    perform set_config('request.jwt.claim.sub', v_rahim::text, true);
    perform public.create_sale(v_sonapur, v_cust, 'retail', null,
      jsonb_build_array(jsonb_build_object('product_id', p_rice, 'qty', 4)),
      jsonb_build_array(jsonb_build_object('method', 'due', 'amount_paisa', 152000)));
    perform public.record_customer_payment(v_cust, 'bkash', 52000, 'BK-SEED-2');

    -- -------------------------------------------------------------------------
    -- Suppliers at Sonapur: not due yet, overdue, and settled
    -- -------------------------------------------------------------------------
    perform set_config('request.jwt.claim.sub', v_sadmin::text, true);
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
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    perform public.record_shop_payment(v_feni, 'cash', 200000, 'TX-SEED-2', null, 'Part payment');
    perform public.record_ledger_adjustment(v_kabirhat, 45000, 'Delivery charge, Nov');

    -- Last, now that both are stocked: Begumganj slips into grace, Chatkhil
    -- past it. Nothing may be written to either after this point.
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    perform public.set_shop_expiry(v_begumganj, current_date - 1);
    perform public.set_shop_expiry(v_chatkhil, current_date - 10);

    perform set_config('request.jwt.claim.sub', '', true);
  end;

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


  -- ---------------------------------------------------------------------------
  -- A month of trading, so every chart, report and day book has something real
  -- to show: a full depot catalogue, regular customers at each shop, and sales
  -- on each of the last 30 days across every payment method.
  -- ---------------------------------------------------------------------------
  declare
    v_depot uuid := '10000000-0000-4000-b000-000000000000';
    v_admin uuid := '00000000-0000-4000-a000-000000000001';
    v_shops uuid[] := array['10000000-0000-4000-b000-000000000001', '10000000-0000-4000-b000-000000000002', '10000000-0000-4000-b000-000000000003']::uuid[];
    v_shop_admins uuid[] := array['00000000-0000-4000-a000-000000000011', '00000000-0000-4000-a000-000000000021', '00000000-0000-4000-a000-000000000031']::uuid[];
    v_staff uuid[][] := array[
      array['00000000-0000-4000-a000-000000000012', '00000000-0000-4000-a000-000000000013'],
      array['00000000-0000-4000-a000-000000000022', '00000000-0000-4000-a000-000000000023'],
      array['00000000-0000-4000-a000-000000000032', '00000000-0000-4000-a000-000000000032']]::uuid[][];
    v_names text[][] := array[
      array['Kamal Hossain', 'Nasrin Begum', 'Rafiq Ahmed', 'Shirin Sultana', 'Mizanur Rahman', 'Taslima Khatun', 'Habibur Rahman'],
      array['Anwar Hossain', 'Farhana Yasmin', 'Delwar Hossain', 'Rokeya Begum', 'Saiful Islam', 'Moushumi Akter', 'Jahangir Alam'],
      array['Nurul Islam', 'Shahnaz Parvin', 'Abul Kalam', 'Lipi Akter', 'Babul Mia', 'Sumi Akter', 'Faruk Ahmed']];
    v_places text[] := array['Sonapur', 'Feni Sadar', 'Kabirhat'];
    v_expense text[] := array['Electricity', 'Transport', 'Tea and snacks', 'Shop boy wages', 'Packaging', 'Mobile recharge'];
    v_methods text[] := array['nagad', 'rocket', 'bank', 'cash'];
    v_new uuid[] := '{}';
    v_items jsonb;
    v_p record;
    v_id uuid;
    v_inv jsonb;
    v_sale jsonb;
    v_lines jsonb;
    v_total bigint;
    v_n int;
    v_r float8;
    v_method text;
    v_cust uuid;
    v_due record;
    s int; d int; k int; i int;
  begin
    perform setseed(0.4242);
    perform set_config('request.jwt.claim.sub', v_admin::text, true);

    -- The rest of the depot catalogue.
    v_items := '[]';
    i := 0;
    for v_p in select * from (values
      ('Chinigura Rice 1kg', 14000, 15000, 16000), ('Nazirshail Rice 5kg', 38000, 40000, 42500),
      ('Basmati Rice 1kg', 19000, 20500, 22000), ('Atta 1kg', 5800, 6200, 6800),
      ('Suji 500g', 3800, 4200, 4500), ('Chira 500g', 4500, 5000, 5500),
      ('Mug Dal 1kg', 14500, 15500, 16500), ('Chola Boot 1kg', 9500, 10500, 11500),
      ('Mustard Oil 1L', 24000, 25500, 27000), ('Palm Oil 1L', 14500, 15500, 16500),
      ('Rice Bran Oil 1L', 19000, 20000, 21500), ('Ghee 200g', 30000, 32000, 34000),
      ('Turmeric Powder 200g', 7000, 7600, 8200), ('Chili Powder 200g', 7500, 8200, 9000),
      ('Cumin 100g', 8500, 9200, 10000), ('Coriander Powder 200g', 5500, 6000, 6600),
      ('Garam Masala 50g', 5000, 5500, 6000), ('Biryani Masala 40g', 6000, 6500, 7000),
      ('Glucose Biscuit', 1600, 1800, 2000), ('Cream Biscuit', 2200, 2500, 2800),
      ('Chanachur 250g', 4500, 5000, 5500), ('Potato Chips', 1800, 2000, 2500),
      ('Instant Noodles 8-pack', 14000, 15000, 16500), ('Fruit Cake', 900, 1000, 1200),
      ('Mineral Water 1.5L', 2400, 2700, 3000), ('Mango Juice 250ml', 2000, 2200, 2500),
      ('Cola 1L', 5200, 5600, 6000), ('Instant Coffee 50g', 16000, 17000, 18500),
      ('Energy Drink 250ml', 3600, 4000, 4500), ('Condensed Milk 397g', 10500, 11200, 12000),
      ('Liquid Milk 1L', 8000, 8500, 9000), ('Butter 100g', 11000, 11800, 12500),
      ('Honey 250g', 25000, 26500, 28000), ('Toothpaste 100g', 8500, 9200, 10000),
      ('Toothbrush', 3000, 3400, 4000), ('Shampoo 180ml', 24000, 25500, 27500),
      ('Hair Oil 200ml', 14000, 15000, 16500), ('Face Wash 100g', 20000, 21500, 23000),
      ('Body Lotion 200ml', 26000, 27500, 29500), ('Sanitary Pad', 11000, 12000, 13000),
      ('Shaving Razor', 4000, 4500, 5000), ('Dish Wash Bar', 1800, 2000, 2500),
      ('Detergent Powder 1kg', 15000, 16000, 17500), ('Toilet Cleaner 500ml', 12000, 13000, 14000),
      ('Floor Cleaner 1L', 16000, 17000, 18500), ('Mosquito Coil', 8000, 8700, 9500),
      ('Matchbox (10 pack)', 1200, 1400, 1600), ('Candles (6 pack)', 3500, 3900, 4500),
      ('Tissue Box', 8000, 8700, 9500)
    ) as t (name, purchase, wholesale, retail) loop
      i := i + 1;
      v_id := public.upsert_product(null, v_depot, v_p.name, '8901000100' || lpad(i::text, 3, '0'), 'pcs',
        v_p.purchase::bigint, v_p.wholesale::bigint, v_p.retail::bigint, null, true);
      v_new := v_new || v_id;
      v_items := v_items || jsonb_build_object('product_id', v_id, 'qty', 300, 'unit_cost_paisa', v_p.purchase);
    end loop;
    -- Three companies, three bills.
    perform public.create_purchase(v_depot, 'National Foods Ltd.', 'NF-2026-1115',
      (select jsonb_agg(e) from jsonb_array_elements(v_items) with ordinality x (e, n) where n <= 18), 'Grains, oil and spices');
    perform public.create_purchase(v_depot, 'Square Consumer Products', 'SQ-44120',
      (select jsonb_agg(e) from jsonb_array_elements(v_items) with ordinality x (e, n) where n > 18 and n <= 33), 'Snacks, drinks and dairy');
    perform public.create_purchase(v_depot, 'ACI Limited', 'ACI-90871',
      (select jsonb_agg(e) from jsonb_array_elements(v_items) with ordinality x (e, n) where n > 33), 'Personal care and cleaning');

    -- Every active shop gets the new lines, and its regular customers.
    for s in 1 .. 3 loop
      perform set_config('request.jwt.claim.sub', v_admin::text, true);
      v_inv := public.create_depot_invoice(v_shops[s],
        (select jsonb_agg(jsonb_build_object('product_id', p, 'qty', 40)) from unnest(v_new) p), 'Full range');
      perform set_config('request.jwt.claim.sub', v_shop_admins[s]::text, true);
      perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');
      for k in 1 .. 7 loop
        perform public.upsert_customer(null, v_shops[s], v_names[s][k], '017' || s || '20000' || lpad(k::text, 2, '0'), v_places[s],
          case when k % 3 = 0 then 300000 else null end, true);
      end loop;
      -- Running costs through the month.
      for k in 1 .. 6 loop
        perform public.save_expense(null, v_shops[s], v_expense[k], (300 + (random() * 2200)::int) * 100, current_date - (k * 4), null);
      end loop;
    end loop;

    -- Thirty days of selling. Each bill is made through create_sale exactly as
    -- the counter makes it, then moved back to its day (no RPC can stamp a bill
    -- in the past; stock movements and due ledger rows keep today's stamp).
    for d in reverse 29 .. 1 loop
      for s in 1 .. 3 loop
        v_n := 3 + floor(random() * 4)::int;
        for k in 1 .. v_n loop
          select coalesce(jsonb_agg(jsonb_build_object('product_id', x.product_id, 'qty', x.qty)), '[]'), coalesce(sum(x.qty * x.retail), 0)
            into v_lines, v_total
            from (select b.product_id, 1 + floor(random() * 2)::int as qty, p.retail_price_paisa as retail
                    from public.stock_balances b join public.products p on p.id = b.product_id
                   where b.shop_id = v_shops[s] and b.saleable_qty >= 5 and p.is_active
                   order by random() limit 1 + floor(random() * 4)::int) x;
          continue when v_total = 0;
          v_r := random();
          v_cust := null;
          v_method := case when v_r < 0.60 then 'cash' when v_r < 0.78 then 'bkash' when v_r < 0.86 then 'nagad'
                           when v_r < 0.90 then 'rocket' when v_r < 0.94 then 'card_bank' else 'due' end;
          if v_method = 'due' then
            select c.id into v_cust from public.customers c
             where c.shop_id = v_shops[s] and c.due_limit_paisa is null order by random() limit 1;
            if v_cust is null then v_method := 'cash'; end if;
          end if;
          perform set_config('request.jwt.claim.sub', v_staff[s][1 + (k % 2)]::text, true);
          v_sale := public.create_sale(v_shops[s], v_cust, 'retail', null, v_lines,
            jsonb_build_array(case v_method
              when 'cash' then jsonb_build_object('method', 'cash', 'amount_paisa', v_total, 'cash_received_paisa', ceil(v_total / 5000.0) * 5000)
              when 'due' then jsonb_build_object('method', 'due', 'amount_paisa', v_total)
              else jsonb_build_object('method', v_method, 'amount_paisa', v_total, 'reference', upper(v_method) || '-' || d || k || s) end));
          update public.sales
             set business_date = current_date - d,
                 created_at = created_at - make_interval(days => d) + make_interval(mins => (k * 47) % 600 - 300)
           where id = (v_sale ->> 'id')::uuid;
          update public.sale_payments
             set business_date = current_date - d,
                 created_at = created_at - make_interval(days => d) + make_interval(mins => (k * 47) % 600 - 300)
           where sale_id = (v_sale ->> 'id')::uuid;
        end loop;
      end loop;
    end loop;

    -- Some of that due comes back, by bKash and in cash.
    for s in 1 .. 3 loop
      perform set_config('request.jwt.claim.sub', v_staff[s][1]::text, true);
      for v_due in select * from public.customer_dues(v_shops[s]) where due_paisa >= 20000 order by due_paisa desc limit 2 loop
        perform public.record_customer_payment(v_due.customer_id,
          (case when v_due.due_paisa % 2 = 0 then 'bkash' else 'cash' end)::public.collect_method,
          (v_due.due_paisa / 3 / 100) * 100, 'DUE-' || s);
      end loop;
    end loop;

    -- The shops pay the depot through the month, in every way they can.
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    for s in 1 .. 3 loop
      for k in 1 .. 4 loop
        perform public.record_shop_payment(v_shops[s], v_methods[k]::public.shop_payment_method,
          (5000 + (random() * 20000)::int) * 100, upper(v_methods[k]) || '-' || s || k,
          now() - make_interval(days => k * 6 + s), 'Part payment');
      end loop;
    end loop;
  end;

end $seed$;

create function private.demo_wipe()
returns void language plpgsql security definer set search_path = '' as $fn$
declare
  v_depot uuid := private.depot_id();
  v_tables text;
begin
  select string_agg(format('public.%I', t.tablename), ', ')
    into v_tables
    from pg_tables t
   where t.schemaname = 'public' and t.tablename not in ('shops', 'profiles', 'business_rules');
  execute 'truncate ' || v_tables || ', private.doc_counters, private.stock_locks restart identity cascade';
  delete from public.business_rules where shop_id is not null;
  -- Profiles go with their login (on delete cascade). Depot admins stay.
  delete from auth.users u
   where u.id in (select p.user_id from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot);
  delete from public.profiles p where p.role <> 'depot_admin' or p.shop_id <> v_depot;
  delete from public.shops s where s.id <> v_depot;
end $fn$;

create function private.require_demo_admin()
returns void language plpgsql stable security definer set search_path = '' as $fn$
begin
  if not private.is_depot_admin() then perform private.fail('NOT_PERMITTED'); end if;
  if coalesce(private.rule_text('demo_mode'), 'false') <> 'true' then perform private.fail('DEMO_MODE_OFF'); end if;
end $fn$;

create function public.demo_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
begin
  if not private.is_depot_admin() then perform private.fail('NOT_PERMITTED'); end if;
  return jsonb_build_object(
    'demo_mode', coalesce(private.rule_text('demo_mode'), 'false') = 'true',
    'shops', (select count(*) from public.shops where type <> 'depot'),
    'products', (select count(*) from public.products),
    'sales', (select count(*) from public.sales));
end $fn$;

create function public.demo_load()
returns jsonb language plpgsql security definer set search_path = ''
set statement_timeout = '120s' as $fn$
declare
  v_caller text := current_setting('request.jwt.claim.sub', true);
begin
  perform private.require_demo_admin();
  if exists (select 1 from public.shops where type <> 'depot') or exists (select 1 from public.products) then
    perform private.fail('DEMO_NOT_EMPTY');
  end if;
  perform private.demo_seed();
  perform set_config('request.jwt.claim.sub', coalesce(v_caller, ''), true);
  perform private.audit('demo_load', 'demo', null, private.depot_id());
  return public.demo_status();
end $fn$;

create function public.demo_remove()
returns jsonb language plpgsql security definer set search_path = ''
set statement_timeout = '120s' as $fn$
begin
  perform private.require_demo_admin();
  perform private.demo_wipe();
  perform private.audit('demo_remove', 'demo', null, private.depot_id());
  return public.demo_status();
end $fn$;

create function public.demo_reset()
returns jsonb language plpgsql security definer set search_path = ''
set statement_timeout = '120s' as $fn$
declare
  v_caller text := current_setting('request.jwt.claim.sub', true);
begin
  perform private.require_demo_admin();
  perform private.demo_wipe();
  perform private.demo_seed();
  perform set_config('request.jwt.claim.sub', coalesce(v_caller, ''), true);
  perform private.audit('demo_reset', 'demo', null, private.depot_id());
  return public.demo_status();
end $fn$;

create function public.go_live()
returns jsonb language plpgsql security definer set search_path = ''
set statement_timeout = '120s' as $fn$
begin
  perform private.require_demo_admin();
  perform private.demo_wipe();
  update public.business_rules set value = 'false', updated_at = now(), updated_by = auth.uid()
   where key = 'demo_mode' and shop_id is null;
  perform private.audit('go_live', 'demo', null, private.depot_id(), null, '{"demo_mode": false}');
  return public.demo_status();
end $fn$;

-- Tests only: turn demo mode back on after a go-live test. Service role only.
create function public.svc_set_demo_mode(p_on boolean)
returns void language sql security definer set search_path = '' as $fn$
  update public.business_rules set value = to_jsonb(p_on), updated_at = now()
   where key = 'demo_mode' and shop_id is null;
$fn$;

revoke execute on function private.demo_seed() from public, anon, authenticated;
revoke execute on function private.demo_wipe() from public, anon, authenticated;
revoke execute on function private.demo_user(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.svc_set_demo_mode(boolean) from public, anon, authenticated;
grant execute on function public.svc_set_demo_mode(boolean) to service_role;
revoke execute on function public.demo_status() from public, anon;
revoke execute on function public.demo_load() from public, anon;
revoke execute on function public.demo_remove() from public, anon;
revoke execute on function public.demo_reset() from public, anon;
revoke execute on function public.go_live() from public, anon;
grant execute on function public.demo_status(), public.demo_load(), public.demo_remove(), public.demo_reset(), public.go_live() to authenticated;
