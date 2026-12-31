import { describe, expect, it } from "vitest";
import { DEPOT, depotProduct, fails, newShop, ok, qty, service, shopDue, taka } from "./helpers";

async function shortDelivery() {
  const s = await newShop("own_business");
  const p = await depotProduct(s.depot, { stock: 20, wholesale: 300, retail: 400 });
  const inv = await ok<{ id: string }>(s.depot.rpc("create_depot_invoice", { p_shop_id: s.shopId, p_items: [{ product_id: p, qty: 10 }] }));
  const { data: item } = await service().from("depot_invoice_items").select("id").eq("invoice_id", inv.id).single();
  await ok(s.admin.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [{ item_id: item!.id, received_qty: 4 }] }));
  const { data: row } = await service().from("invoice_shortages").select("id").eq("invoice_id", inv.id).single();
  const settle = (p_outcome: string, p_qty: number, p_reason: string | null = null) =>
    s.depot.rpc("settle_shortage", { p_shortage_id: row!.id, p_outcome, p_qty, p_reason });
  return { ...s, p, settle };
}

describe("Missing units", () => {
  it("found pieces go on a new delivery and are owed only once confirmed", async () => {
    const s = await shortDelivery();
    expect(await shopDue(s.shopId)).toBe(taka(1200));
    const sent = await ok<{ remaining: number; invoice_id: string }>(s.settle("resend", 6));
    expect(sent.remaining).toBe(0);
    expect(await shopDue(s.shopId)).toBe(taka(1200));
    expect(await qty(DEPOT, s.p)).toBe(10);
    await ok(s.admin.rpc("confirm_invoice_receipt", { p_invoice_id: sent.invoice_id }));
    expect(await shopDue(s.shopId)).toBe(taka(3000));
    expect(await qty(s.shopId, s.p)).toBe(10);
    await fails(s.settle("resend", 1), "ALREADY_RESOLVED");
  });

  it("part lost, part kept: dues never move and the rows add up", async () => {
    const s = await shortDelivery();
    await fails(s.settle("write_off", 2), "REASON_REQUIRED");
    await fails(s.settle("restock", 7), "INVALID_QTY");
    expect(await ok(s.settle("write_off", 2, "lost_on_way"))).toMatchObject({ remaining: 4 });
    expect(await ok(s.settle("restock", 4))).toMatchObject({ remaining: 0 });
    expect(await qty(DEPOT, s.p)).toBe(14);
    expect(await shopDue(s.shopId)).toBe(taka(1200));
  });

  it("only the depot settles", async () => {
    const s = await shortDelivery();
    const { data } = await service().from("invoice_shortages").select("id").eq("shop_id", s.shopId).single();
    await fails(s.admin.rpc("settle_shortage", { p_shortage_id: data!.id, p_outcome: "restock", p_qty: 1 }), "NOT_PERMITTED");
  });
});
