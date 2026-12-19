import { describe, expect, it } from "vitest";
import { as, DEPOT, depotProduct, fails, newShop, ok, qty, service, shopDue, SONAPUR, taka } from "./helpers";

describe("Phase 3: depot sells to shops, returns, damaged", () => {
  it("invoice 30 × ৳120 → depot −30; Sonapur confirms → shop +30, due +৳3,600 (R1)", async () => {
    const [depot, sonapur] = await Promise.all([as("depotAdmin"), as("sonapurAdmin")]);
    const p = await depotProduct(depot, { stock: 100, wholesale: 120 });
    const due0 = await shopDue(SONAPUR);
    const inv = await ok<{ id: string; total_paisa: number }>(depot.rpc("create_depot_invoice", { p_shop_id: SONAPUR, p_items: [{ product_id: p, qty: 30 }] }));
    expect(inv.total_paisa).toBe(taka(3600));
    expect(await qty(DEPOT, p)).toBe(70);
    expect(await shopDue(SONAPUR)).toBe(due0); // nothing owed until it arrives
    await ok(sonapur.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [] }));
    expect(await qty(SONAPUR, p)).toBe(30);
    expect((await shopDue(SONAPUR)) - due0).toBe(taka(3600));
  });

  it("invoice 200 when the depot has 99 → INSUFFICIENT_STOCK: available=99, nothing written", async () => {
    const depot = await as("depotAdmin");
    const p = await depotProduct(depot, { stock: 99 });
    const { count: before } = await service().from("depot_invoices").select("id", { count: "exact", head: true });
    await fails(depot.rpc("create_depot_invoice", { p_shop_id: SONAPUR, p_items: [{ product_id: p, qty: 200 }] }), "INSUFFICIENT_STOCK: available=99");
    const { count: after } = await service().from("depot_invoices").select("id", { count: "exact", head: true });
    expect(after).toBe(before);
    expect(await qty(DEPOT, p)).toBe(99);
  });

  it("confirm 28 of 30 → shop +28, due +৳3,360, shortage 2; resolve → depot +2", async () => {
    const [depot, sonapur] = await Promise.all([as("depotAdmin"), as("sonapurAdmin")]);
    const p = await depotProduct(depot, { stock: 30, wholesale: 120 });
    const due0 = await shopDue(SONAPUR);
    const inv = await ok<{ id: string }>(depot.rpc("create_depot_invoice", { p_shop_id: SONAPUR, p_items: [{ product_id: p, qty: 30 }] }));
    const { data: item } = await service().from("depot_invoice_items").select("id").eq("invoice_id", inv.id).single();
    await ok(sonapur.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [{ item_id: item!.id, received_qty: 28 }] }));
    expect(await qty(SONAPUR, p)).toBe(28);
    expect((await shopDue(SONAPUR)) - due0).toBe(taka(3360));
    const { data: shortage } = await service().from("invoice_shortages").select("id, qty").eq("invoice_id", inv.id).single();
    expect(shortage?.qty).toBe(2);
    const { data: invRow } = await service().from("depot_invoices").select("status").eq("id", inv.id).single();
    expect(invRow?.status).toBe("received_with_shortage");
    await ok(depot.rpc("resolve_shortage", { p_shortage_id: shortage!.id, p_resolution: "restock", p_note: null }));
    expect(await qty(DEPOT, p)).toBe(2);
  });

  it("return 5 (3 good, 2 damaged) → credit ৳600; inspect → restock 3, damaged 2 (R2)", async () => {
    const [depot, sonapur] = await Promise.all([as("depotAdmin"), as("sonapurAdmin")]);
    const p = await depotProduct(depot, { stock: 10, wholesale: 120 });
    const inv = await ok<{ id: string }>(depot.rpc("create_depot_invoice", { p_shop_id: SONAPUR, p_items: [{ product_id: p, qty: 10 }] }));
    await ok(sonapur.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [] }));
    const due0 = await shopDue(SONAPUR);
    const ret = await ok<{ id: string; credit_total_paisa: number }>(sonapur.rpc("create_shop_return", {
      p_shop_id: SONAPUR, p_note: null,
      p_items: [{ product_id: p, qty: 3, condition: "good" }, { product_id: p, qty: 2, condition: "damaged" }],
    }));
    expect(ret.credit_total_paisa).toBe(taka(600));
    expect(await qty(SONAPUR, p)).toBe(5);
    expect(await qty(DEPOT, p, "returned")).toBe(5);
    expect((await shopDue(SONAPUR)) - due0).toBe(-taka(600));
    await ok(depot.rpc("inspect_return", { p_return_id: ret.id, p_items: [] }));
    expect(await qty(DEPOT, p, "returned")).toBe(0);
    expect(await qty(DEPOT, p)).toBe(3);
    expect(await qty(DEPOT, p, "damaged")).toBe(2);
  });

  it("mark 4 damaged then return them to the company → damaged −4", async () => {
    const depot = await as("depotAdmin");
    const p = await depotProduct(depot, { stock: 10 });
    await ok(depot.rpc("mark_damaged", { p_shop_id: DEPOT, p_product_id: p, p_qty: 4, p_note: null }));
    expect(await qty(DEPOT, p, "damaged")).toBe(4);
    await ok(depot.rpc("create_company_return", { p_supplier_name: "Co", p_items: [{ product_id: p, qty: 4 }], p_note: null }));
    expect(await qty(DEPOT, p, "damaged")).toBe(0);
    expect(await qty(DEPOT, p)).toBe(6);
  });

  it("two invoices at the same moment for the last 10 units → exactly one succeeds", async () => {
    const [depotA, depotB] = await Promise.all([as("depotAdmin"), as("depotAdmin")]);
    const p = await depotProduct(depotA, { stock: 10 });
    const results = await Promise.all([
      depotA.rpc("create_depot_invoice", { p_shop_id: SONAPUR, p_items: [{ product_id: p, qty: 10 }] }),
      depotB.rpc("create_depot_invoice", { p_shop_id: SONAPUR, p_items: [{ product_id: p, qty: 10 }] }),
    ]);
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.message).toMatch(/^INSUFFICIENT_STOCK: available=0/);
    expect(await qty(DEPOT, p)).toBe(0);
  });

  // D2, answered by the client on 2026-12-19: a partnership shop owes the depot when goods arrive.
  it("a partnership shop owes for what it receives (D2 = on_arrival) and the invoice saves the mode", async () => {
    const [depot, feni] = await Promise.all([as("depotAdmin"), as("feniAdmin")]);
    const FENI = "10000000-0000-4000-b000-000000000002";
    const p = await depotProduct(depot, { stock: 5, wholesale: 120 });
    const due0 = await shopDue(FENI);
    const inv = await ok<{ id: string }>(depot.rpc("create_depot_invoice", { p_shop_id: FENI, p_items: [{ product_id: p, qty: 5 }] }));
    expect(await shopDue(FENI)).toBe(due0); // nothing owed while it is on the road
    await ok(feni.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [] }));
    expect((await shopDue(FENI)) - due0).toBe(taka(600));
    const { data } = await service().from("depot_invoices").select("billing_mode").eq("id", inv.id).single();
    expect(data?.billing_mode).toBe("on_arrival");
  });

  it("a shop set to after_sale adds no due, and an invoice keeps the mode it was sent with (R3)", async () => {
    const shop = await newShop("partnership");
    const p = await depotProduct(shop.depot, { stock: 10, wholesale: 120 });
    await ok(shop.depot.rpc("set_business_rule", { p_key: "partnership_billing_mode", p_shop_id: shop.shopId, p_value: "after_sale" }));
    const send = () => ok<{ id: string }>(shop.depot.rpc("create_depot_invoice", { p_shop_id: shop.shopId, p_items: [{ product_id: p, qty: 5 }] }));
    const first = await send();
    // Changing the rule later does not rewrite what was already sent.
    await ok(shop.depot.rpc("set_business_rule", { p_key: "partnership_billing_mode", p_shop_id: shop.shopId, p_value: "on_arrival" }));
    const second = await send();
    await ok(shop.admin.rpc("confirm_invoice_receipt", { p_invoice_id: first.id, p_items: [] }));
    expect(await shopDue(shop.shopId)).toBe(0);
    await ok(shop.admin.rpc("confirm_invoice_receipt", { p_invoice_id: second.id, p_items: [] }));
    expect(await shopDue(shop.shopId)).toBe(taka(600));
    const { data } = await service().from("depot_invoices").select("id, billing_mode").in("id", [first.id, second.id]);
    expect(Object.fromEntries((data ?? []).map((r) => [r.id, r.billing_mode]))).toEqual({ [first.id]: "after_sale", [second.id]: "on_arrival" });
  });
});
