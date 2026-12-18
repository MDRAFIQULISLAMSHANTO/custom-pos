import { describe, expect, it } from "vitest";
import { as, depotProduct, newShop, ok, shopDue, stockShop, taka } from "./helpers";

type Row = { amount_paisa: number; balance_paisa: number; type: string; note: string | null; is_opening: boolean };

describe("Phase 4: shop payments and ledger", () => {
  it("due ৳3,000; bKash ৳2,000 ref TX123 → due ৳1,000; three lines with running balances", async () => {
    const shop = await newShop("own_business");
    const depot = await as("depotAdmin");
    // ৳3,000 owed from two received invoices (15 + 10 pieces at ৳120).
    const p = await depotProduct(depot, { stock: 25, wholesale: 120 });
    await stockShop(depot, shop.admin, shop.shopId, p, 15);
    await stockShop(depot, shop.admin, shop.shopId, p, 10);
    expect(await shopDue(shop.shopId)).toBe(taka(3000));
    const pay = await ok<{ due_paisa: number }>(depot.rpc("record_shop_payment", { p_shop_id: shop.shopId, p_method: "bkash", p_amount_paisa: taka(2000), p_reference: "TX123", p_received_at: null, p_note: null }));
    expect(pay.due_paisa).toBe(taka(1000));
    expect(await shopDue(shop.shopId)).toBe(taka(1000));

    const depotView = await ok<Row[]>(depot.rpc("shop_ledger", { p_shop_id: shop.shopId, p_from: null, p_to: null }));
    expect(depotView.map((r) => [r.type, r.amount_paisa, r.balance_paisa])).toEqual([
      ["invoice", taka(1800), taka(1800)],
      ["invoice", taka(1200), taka(3000)],
      ["payment", -taka(2000), taka(1000)],
    ]);
    expect(depotView[2]?.note).toContain("TX123");

    // The shop sees the same ledger to the paisa.
    const shopView = await ok<Row[]>(shop.admin.rpc("shop_ledger", { p_shop_id: shop.shopId, p_from: null, p_to: null }));
    expect(shopView).toEqual(depotView);
  });

  it("with an opening line when a period is chosen", async () => {
    const shop = await newShop("own_business");
    const depot = await as("depotAdmin");
    await ok(depot.rpc("record_ledger_adjustment", { p_shop_id: shop.shopId, p_amount_paisa: taka(3000), p_note: "Opening" }));
    // A minute ahead: this machine's clock may trail the database server's by seconds.
    const from = new Date(Date.now() + 60_000).toISOString();
    const rows = await ok<Row[]>(depot.rpc("shop_ledger", { p_shop_id: shop.shopId, p_from: from, p_to: null }));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ is_opening: true, balance_paisa: taka(3000) });
  });

  it("shops can't record payments; staff can't read the ledger", async () => {
    const shop = await newShop("own_business");
    expect((await shop.admin.rpc("record_shop_payment", { p_shop_id: shop.shopId, p_method: "cash", p_amount_paisa: 100 })).error).not.toBeNull();
    const { data } = await shop.staff.from("shop_ledger_entries").select("id").eq("shop_id", shop.shopId);
    expect(data ?? []).toEqual([]);
  });
});
