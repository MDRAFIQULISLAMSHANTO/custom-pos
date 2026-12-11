-- Demo data for local testing. Every stock and money change goes through the
-- same RPCs the app uses, acting as the seeded users.

insert into public.shops (id, type, name, code, address, phone, expires_at) values
  ('10000000-0000-4000-b000-000000000000', 'depot', 'Moon Star''s Traders', 'depot', 'Maijdee, Noakhali', '01700-000000', null),
  ('10000000-0000-4000-b000-000000000001', 'own_business', 'Sonapur Store', 'sonapur', 'Sonapur Bazar', '01711-000001', (date '2027-12-31')::timestamp at time zone 'Asia/Dhaka'),
  ('10000000-0000-4000-b000-000000000002', 'partnership', 'Feni Traders', 'feni', 'Feni Sadar', '01711-000002', null),
  ('10000000-0000-4000-b000-000000000003', 'own_business', 'Kabirhat Store', 'kabirhat', 'Kabirhat Bazar', '01711-000003', (current_date + 5)::timestamp at time zone 'Asia/Dhaka'),
  ('10000000-0000-4000-b000-000000000004', 'partnership', 'Companiganj Traders', 'companiganj', 'Companiganj', '01711-000004', null);

insert into public.profiles (user_id, shop_id, role, display_name, username, approval_pin_hash) values
  ('00000000-0000-4000-a000-000000000001', '10000000-0000-4000-b000-000000000000', 'depot_admin', 'Depot Admin', 'admin', extensions.crypt('111111', extensions.gen_salt('bf'))),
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

do $$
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
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', false);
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
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000011', false);
  perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', false);
  v_inv := public.create_depot_invoice(v_feni, v_items, 'Opening stock for Feni');
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000021', false);
  perform public.confirm_invoice_receipt((v_inv ->> 'id')::uuid, '[]');

  -- One invoice left waiting at Kabirhat so the receive flow can be tried.
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', false);
  perform public.create_depot_invoice(v_kabirhat,
    jsonb_build_array(jsonb_build_object('product_id', v_ids[1], 'qty', 30), jsonb_build_object('product_id', v_ids[5], 'qty', 30)),
    'Waiting for receipt');
  perform public.record_shop_payment(v_sonapur, 'bkash', 500000, 'TX-SEED-1', null, 'Part payment');

  -- Customers.
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000011', false);
  v_cust := public.upsert_customer(null, v_sonapur, 'Abdul Hamid', '01811000001', 'Sonapur', 500000, true);
  perform public.upsert_customer(null, v_sonapur, 'Rina Akter', '01811000002', 'Sonapur', null, true);
  perform public.save_expense(null, v_sonapur, 'Electricity', 120000, current_date, 'Monthly bill');

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000021', false);
  perform public.upsert_customer(null, v_feni, 'Selim Uddin', '01911000001', 'Feni', 300000, true);
  perform public.save_expense(null, v_feni, 'Rent', 500000, current_date, 'Shop rent');

  -- A couple of bills at Sonapur by Rahim.
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000012', false);
  perform public.create_sale(v_sonapur, null, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', v_ids[1], 'qty', 2), jsonb_build_object('product_id', v_ids[5], 'qty', 1)),
    jsonb_build_array(jsonb_build_object('method', 'cash', 'amount_paisa', 50500, 'cash_received_paisa', 60000)));
  perform public.create_sale(v_sonapur, v_cust, 'retail', null,
    jsonb_build_array(jsonb_build_object('product_id', v_ids[3], 'qty', 1), jsonb_build_object('product_id', v_ids[12], 'qty', 1, 'is_incentive', true)),
    jsonb_build_array(jsonb_build_object('method', 'bkash', 'amount_paisa', 20000, 'reference', 'BK1'),
                      jsonb_build_object('method', 'due', 'amount_paisa', 18000)));

  perform set_config('request.jwt.claim.sub', '', false);
end $$;
