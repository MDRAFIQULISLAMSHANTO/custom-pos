import { describe, expect, it } from "vitest";
import { depotProduct, fails, newShop, ok, qty, sell, service, stockShop, taka } from "./helpers";

async function setup() {
  const shop = await newShop("own_business");
  const p = await depotProduct(shop.depot, { stock: 20, wholesale: 300, retail: 400 });
  const gift = await depotProduct(shop.depot, { stock: 5, cost: 50, wholesale: 60, retail: 80 });
  await stockShop(shop.depot, shop.admin, shop.shopId, p, 20);
  await stockShop(shop.depot, shop.admin, shop.shopId, gift, 5);
  return { ...shop, p, gift };
}

describe("Phase 6: customers, dues, incentives, returns", () => {
  it("walk-in customer with Due → FLYING_CUSTOMER_NO_DUE", async () => {
    const s = await setup();
    await fails(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 2 }], [{ method: "due", amount_paisa: taka(800) }]), "FLYING_CUSTOMER_NO_DUE");
  });

  it("limit ৳5,000, due ৳4,500, new due ৳800 → DUE_LIMIT_EXCEEDED; null = no limit, 0 = none (R6)", async () => {
    const s = await setup();
    const cheap = await depotProduct(s.depot, { stock: 1, cost: 80, wholesale: 90, retail: 100 });
    await stockShop(s.depot, s.admin, s.shopId, cheap, 1);
    const c = await ok<string>(s.admin.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Limit", p_phone: "01700000001", p_due_limit_paisa: taka(5000) }));
    // ৳4,500 of due from earlier bills: 11 × ৳400 + 1 × ৳100.
    await ok(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 11 }], [{ method: "due", amount_paisa: taka(4400) }], { p_customer_id: c }));
    await ok(sell(s.staff, s.shopId, [{ product_id: cheap, qty: 1 }], [{ method: "due", amount_paisa: taka(100) }], { p_customer_id: c }));
    const msg = await fails(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 2 }], [{ method: "due", amount_paisa: taka(800) }], { p_customer_id: c }), "DUE_LIMIT_EXCEEDED");
    expect(msg).toContain(`available=${taka(500)}`);

    const zero = await ok<string>(s.admin.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Zero", p_phone: "01700000002", p_due_limit_paisa: 0 }));
    await fails(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "due", amount_paisa: taka(400) }], { p_customer_id: zero }), "DUE_LIMIT_EXCEEDED");
    const open = await ok<string>(s.admin.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Open", p_phone: "01700000003", p_due_limit_paisa: null }));
    await ok(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "due", amount_paisa: taka(400) }], { p_customer_id: open }));
  });

  it("due ৳800 then cash ৳500 → due ৳300", async () => {
    const s = await setup();
    const c = await ok<string>(s.staff.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Rina", p_phone: "01800000001" }));
    await ok(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 2 }], [{ method: "due", amount_paisa: taka(800) }], { p_customer_id: c }));
    const pay = await ok<{ due_paisa: number }>(s.staff.rpc("record_customer_payment", { p_customer_id: c, p_method: "cash", p_amount_paisa: taka(500), p_reference: null }));
    expect(pay.due_paisa).toBe(taka(300));
    await fails(s.staff.rpc("record_customer_payment", { p_customer_id: c, p_method: "cash", p_amount_paisa: taka(301), p_reference: null }), "OVERPAYMENT");
  });

  it("staff can't set a due limit", async () => {
    const s = await setup();
    await fails(s.staff.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "X", p_phone: "01800000009", p_due_limit_paisa: 100 }), "NOT_PERMITTED");
  });

  it("incentive: 1 free gift → stock −1, line ৳0, report shows qty 1 and its cost", async () => {
    const s = await setup();
    const sale = await ok<{ id: string; total_paisa: number }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }, { product_id: s.gift, qty: 1, is_incentive: true }], [{ method: "cash", amount_paisa: taka(400) }]));
    expect(sale.total_paisa).toBe(taka(400));
    expect(await qty(s.shopId, s.gift)).toBe(4);
    const { data: line } = await service().from("sale_items").select("unit_price_paisa, line_total_paisa, unit_cost_paisa").eq("sale_id", sale.id).eq("is_incentive", true).single();
    expect(line).toEqual({ unit_price_paisa: 0, line_total_paisa: 0, unit_cost_paisa: taka(60) });
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
    const report = await ok<{ product_id: string; qty: number; cost_paisa: number }[]>(s.admin.rpc("report_incentives", { p_shop_id: s.shopId, p_from: today, p_to: today }));
    expect(report).toEqual([expect.objectContaining({ product_id: s.gift, qty: 1, cost_paisa: taka(60) })]);
  });

  it("customer return: staff request, admin approves → stock back, due reduced", async () => {
    const s = await setup();
    const c = await ok<string>(s.staff.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Ret", p_phone: "01800000002" }));
    const sale = await ok<{ id: string }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 3 }], [{ method: "due", amount_paisa: taka(1200) }], { p_customer_id: c }));
    const { data: item } = await service().from("sale_items").select("id").eq("sale_id", sale.id).single();
    const req = await ok<{ id: string; refund_total_paisa: number }>(s.staff.rpc("request_customer_return", { p_sale_id: sale.id, p_items: [{ sale_item_id: item!.id, qty: 2, condition: "good" }], p_refund_method: "due_reduction", p_note: null }));
    expect(req.refund_total_paisa).toBe(taka(800));
    await fails(s.staff.rpc("decide_customer_return", { p_return_id: req.id, p_approve: true }), "NOT_PERMITTED");
    const before = await qty(s.shopId, s.p);
    await ok(s.admin.rpc("decide_customer_return", { p_return_id: req.id, p_approve: true, p_note: null }));
    expect(await qty(s.shopId, s.p)).toBe(before + 2);
    const { data: dueRows } = await service().from("customer_ledger_entries").select("amount_paisa").eq("customer_id", c);
    expect((dueRows ?? []).reduce((a: number, r: { amount_paisa: number }) => a + r.amount_paisa, 0)).toBe(taka(400));
    await fails(s.staff.rpc("request_customer_return", { p_sale_id: sale.id, p_items: [{ sale_item_id: item!.id, qty: 2, condition: "good" }], p_refund_method: "cash", p_note: null }), "INVALID_QTY");
  });
});
