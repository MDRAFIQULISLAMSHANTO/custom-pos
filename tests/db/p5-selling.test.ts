import { describe, expect, it } from "vitest";
import { as, depotProduct, fails, newShop, ok, qty, sell, service, stockShop, taka } from "./helpers";

async function shopWithProduct(stock = 10, retail = 400, wholesale = 300) {
  const shop = await newShop("own_business");
  const p = await depotProduct(shop.depot, { stock, wholesale, retail, cost: wholesale - 50 });
  await stockShop(shop.depot, shop.admin, shop.shopId, p, stock);
  return { ...shop, p };
}

describe("Phase 5: selling at the counter", () => {
  it("2 × ৳400 = ৳800; cash received ৳1,000 → change ৳200 (saved for the receipt)", async () => {
    const s = await shopWithProduct();
    const sale = await ok<{ id: string; total_paisa: number; change_paisa: number; bill_no: number }>(
      sell(s.staff, s.shopId, [{ product_id: s.p, qty: 2 }], [{ method: "cash", amount_paisa: taka(800), cash_received_paisa: taka(1000) }]),
    );
    expect(sale.total_paisa).toBe(taka(800));
    expect(sale.change_paisa).toBe(taka(200));
    const { data } = await service().from("sale_payments").select("cash_received_paisa, change_paisa").eq("sale_id", sale.id).single();
    expect(data).toEqual({ cash_received_paisa: taka(1000), change_paisa: taka(200) });
    expect(await qty(s.shopId, s.p)).toBe(8);
  });

  it("the same product twice in one cart becomes one line of 2", async () => {
    const s = await shopWithProduct();
    const sale = await ok<{ id: string }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }, { product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(800) }]));
    const { data } = await service().from("sale_items").select("qty").eq("sale_id", sale.id);
    expect(data).toEqual([{ qty: 2 }]);
  });

  it("selling with 0 stock → INSUFFICIENT_STOCK and nothing is written", async () => {
    const s = await shopWithProduct(1);
    const empty = await depotProduct(s.depot, { stock: 0 });
    const { count: before } = await service().from("sales").select("id", { count: "exact", head: true }).eq("shop_id", s.shopId);
    await fails(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }, { product_id: empty, qty: 1 }], [{ method: "cash", amount_paisa: taka(400 + 150) }]), "INSUFFICIENT_STOCK: available=0");
    const { count: after } = await service().from("sales").select("id", { count: "exact", head: true }).eq("shop_id", s.shopId);
    expect(after).toBe(before);
    expect(await qty(s.shopId, s.p)).toBe(1);
  });

  it("prices come from the product: a client price is ignored", async () => {
    const s = await shopWithProduct();
    const sale = await ok<{ total_paisa: number }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 2, unit_price_paisa: 1 } as never], [{ method: "cash", amount_paisa: taka(800) }]));
    expect(sale.total_paisa).toBe(taka(800));
  });

  it("wholesale needs an admin PIN; the sale records who sold and who approved (R5)", async () => {
    const s = await shopWithProduct();
    await fails(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(300) }], { p_price_type: "wholesale" }), "APPROVAL_REQUIRED");
    await ok(service().rpc("svc_set_approval_pin", { p_user_id: s.adminId, p_pin: "246810" }));
    const bad = await ok<{ ok: boolean; error: string }>(s.staff.rpc("approve_wholesale", { p_shop_id: s.shopId, p_pin: "000000" }));
    expect(bad).toMatchObject({ ok: false, error: "INVALID_PIN" });
    const good = await ok<{ ok: boolean; approval_id: string }>(s.staff.rpc("approve_wholesale", { p_shop_id: s.shopId, p_pin: "246810" }));
    const sale = await ok<{ id: string; total_paisa: number }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(300) }], { p_price_type: "wholesale", p_approval_id: good.approval_id }));
    expect(sale.total_paisa).toBe(taka(300));
    const { data } = await service().from("sales").select("staff_id, approved_by, price_type").eq("id", sale.id).single();
    expect(data).toEqual({ staff_id: s.staffId, approved_by: s.adminId, price_type: "wholesale" });
    // An approval works once.
    await fails(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(300) }], { p_price_type: "wholesale", p_approval_id: good.approval_id }), "APPROVAL_REQUIRED");
  });

  it("split ৳500 cash + ৳300 bKash on ৳800 → accepted; payments of ৳700 → rejected", async () => {
    const s = await shopWithProduct();
    await ok(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 2 }], [{ method: "cash", amount_paisa: taka(500) }, { method: "bkash", amount_paisa: taka(300), reference: "BK1" }]));
    await fails(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 2 }], [{ method: "cash", amount_paisa: taka(400) }, { method: "bkash", amount_paisa: taka(300) }]), "PAYMENT_MISMATCH");
  });

  it("bill numbers are sequential per shop and the same client_ref is saved once", async () => {
    const s = await shopWithProduct();
    const ref = crypto.randomUUID();
    const a = await ok<{ bill_no: number; id: string }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(400) }], { p_client_ref: ref }));
    const again = await ok<{ id: string; duplicate: boolean }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(400) }], { p_client_ref: ref }));
    expect(again).toMatchObject({ id: a.id, duplicate: true });
    const b = await ok<{ bill_no: number }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(400) }]));
    expect(a.bill_no).toBe(1);
    expect(b.bill_no).toBe(2);
    expect(await qty(s.shopId, s.p)).toBe(8);
  });

  it("the sale snapshots average cost and writes audit", async () => {
    const s = await shopWithProduct(10, 400, 300);
    const sale = await ok<{ id: string }>(sell(s.staff, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(400) }]));
    const { data } = await service().from("sale_items").select("unit_cost_paisa, unit_price_paisa").eq("sale_id", sale.id).single();
    expect(data).toEqual({ unit_cost_paisa: taka(300), unit_price_paisa: taka(400) });
    const { count } = await service().from("audit_log").select("id", { count: "exact", head: true }).eq("entity", "sale").eq("entity_id", sale.id);
    expect(count).toBe(1);
  });

  it("depot admins don't sell at the counter", async () => {
    const s = await shopWithProduct();
    const depot = await as("depotAdmin");
    await fails(sell(depot, s.shopId, [{ product_id: s.p, qty: 1 }], [{ method: "cash", amount_paisa: taka(400) }]), "NOT_PERMITTED");
  });
});
