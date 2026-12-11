import { describe, expect, it } from "vitest";
import { as, DEPOT, depotProduct, fails, FENI, newShop, ok, sell, SONAPUR, stockShop, taka, uniq } from "./helpers";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

describe("Phase 8: own-business and partnership rules", () => {
  it("partnership admin calls create_purchase → NOT_PERMITTED (also products, damaged, counts)", async () => {
    const feni = await as("feniAdmin");
    const depot = await as("depotAdmin");
    const p = await depotProduct(depot, { stock: 1 });
    await fails(feni.rpc("create_purchase", { p_shop_id: FENI, p_supplier_name: "X", p_supplier_invoice_no: "1", p_items: [{ product_id: p, qty: 1, unit_cost_paisa: 1 }] }), "NOT_PERMITTED");
    await fails(feni.rpc("upsert_product", { p_id: null, p_owner_shop_id: FENI, p_name: "X", p_barcode: uniq(), p_unit: "pcs", p_purchase_price_paisa: 1, p_wholesale_price_paisa: 1, p_retail_price_paisa: 1 }), "NOT_PERMITTED");
    await fails(feni.rpc("start_stock_count", { p_shop_id: FENI }), "NOT_PERMITTED");
  });

  it("own business adds its own product: only that shop sees it; the depot only with D11 = everything", async () => {
    const shop = await newShop("own_business");
    const own = await ok<string>(shop.admin.rpc("upsert_product", { p_id: null, p_owner_shop_id: shop.shopId, p_name: "Local snack", p_barcode: uniq("OWN"), p_unit: "pcs", p_purchase_price_paisa: 1000, p_wholesale_price_paisa: 1200, p_retail_price_paisa: 1500 }));
    await ok(shop.admin.rpc("create_purchase", { p_shop_id: shop.shopId, p_supplier_name: "Local", p_supplier_invoice_no: "L1", p_items: [{ product_id: own, qty: 5, unit_cost_paisa: 1000 }] }));
    expect((await shop.staff.from("products").select("id").eq("id", own)).data).toHaveLength(1);
    const feni = await as("feniAdmin");
    expect((await feni.from("products").select("id").eq("id", own)).data).toEqual([]);
    const depot = await as("depotAdmin");
    expect((await depot.from("products").select("id").eq("id", own)).data).toEqual([]);
    await ok(depot.rpc("set_business_rule", { p_key: "depot_visibility_own_business", p_shop_id: shop.shopId, p_value: "everything" }));
    expect((await depot.from("products").select("id").eq("id", own)).data).toHaveLength(1);
    // Own business can't change depot prices.
    const dp = await depotProduct(depot);
    await fails(shop.admin.rpc("upsert_product", { p_id: dp, p_owner_shop_id: DEPOT, p_name: "x", p_barcode: null, p_unit: "pcs", p_purchase_price_paisa: 1, p_wholesale_price_paisa: 1, p_retail_price_paisa: 1 }), "NOT_PERMITTED");
    void SONAPUR;
  });

  it("partnership month: sales ৳50,000, COGS ৳40,000, expenses ৳2,000 → profit ৳8,000; 40% → ৳3,200 / ৳4,800; identical for both sides", async () => {
    const shop = await newShop("partnership");
    const depot = shop.depot;
    const before = await ok<{ share_pct: number | null }>(shop.admin.rpc("shop_pnl", { p_shop_id: shop.shopId, p_from: today(), p_to: today() }));
    expect(before.share_pct).toBeNull(); // "Share not set"

    const p = await depotProduct(depot, { stock: 100, cost: 350, wholesale: 400, retail: 500 });
    await stockShop(depot, shop.admin, shop.shopId, p, 100);
    await ok(sell(shop.staff, shop.shopId, [{ product_id: p, qty: 100 }], [{ method: "cash", amount_paisa: taka(50000) }]));
    await ok(shop.admin.rpc("save_expense", { p_id: null, p_shop_id: shop.shopId, p_category: "Rent", p_amount_paisa: taka(2000), p_spent_on: today(), p_note: null }));
    await ok(depot.rpc("set_business_rule", { p_key: "partnership_profit_share_pct", p_shop_id: shop.shopId, p_value: 40 }));

    const partner = await ok<Record<string, number>>(shop.admin.rpc("shop_pnl", { p_shop_id: shop.shopId, p_from: today(), p_to: today() }));
    const depotView = await ok<Record<string, number>>(depot.rpc("shop_pnl", { p_shop_id: shop.shopId, p_from: today(), p_to: today() }));
    expect(partner).toMatchObject({
      sales_paisa: taka(50000), cogs_paisa: taka(40000), expenses_paisa: taka(2000), net_profit_paisa: taka(8000),
      share_pct: 40, depot_share_paisa: taka(3200), partner_share_paisa: taka(4800),
    });
    expect(depotView).toEqual(partner);
  });
});
