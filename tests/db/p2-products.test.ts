import { describe, expect, it } from "vitest";
import { as, DEPOT, depotProduct, fails, ok, qty, service, taka, uniq } from "./helpers";

describe("Phase 2: products and depot stock", () => {
  it("purchase 150 at ৳100 → depot saleable 150, movement cost ৳100", async () => {
    const depot = await as("depotAdmin");
    const p = await depotProduct(depot);
    expect(await qty(DEPOT, p)).toBe(0);
    // The bill number has to be unique: a supplier's bill cannot be entered
    // twice (`DUPLICATE_BILL`), and this suite re-runs without a reset.
    await ok(depot.rpc("create_purchase", { p_shop_id: DEPOT, p_supplier_name: "Co", p_supplier_invoice_no: uniq("X"), p_items: [{ product_id: p, qty: 150, unit_cost_paisa: taka(100) }] }));
    expect(await qty(DEPOT, p)).toBe(150);
    const { data } = await service().from("stock_movements").select("unit_cost_paisa, qty, type").eq("product_id", p);
    expect(data).toEqual([{ unit_cost_paisa: 10000, qty: 150, type: "company_purchase" }]);
  });

  it("reorder level 100: 101 → no alert; remove 2 → 99 → alert", async () => {
    const depot = await as("depotAdmin");
    const p = await depotProduct(depot, { stock: 101, reorder: 100 });
    const before = await ok<{ product_id: string }[]>(depot.rpc("low_stock", { p_shop_id: DEPOT }));
    expect(before.some((r) => r.product_id === p)).toBe(false);
    await ok(depot.rpc("mark_damaged", { p_shop_id: DEPOT, p_product_id: p, p_qty: 2, p_note: null }));
    const after = await ok<{ product_id: string; saleable_qty: number }[]>(depot.rpc("low_stock", { p_shop_id: DEPOT }));
    expect(after.find((r) => r.product_id === p)?.saleable_qty).toBe(99);
  });

  it("duplicate barcode for the same owner is rejected", async () => {
    const depot = await as("depotAdmin");
    const barcode = uniq("DUP");
    const args = { p_id: null, p_owner_shop_id: DEPOT, p_name: "A", p_barcode: barcode, p_unit: "pcs", p_purchase_price_paisa: 1, p_wholesale_price_paisa: 1, p_retail_price_paisa: 1 };
    await ok(depot.rpc("upsert_product", args));
    await fails(depot.rpc("upsert_product", args), "DUPLICATE_BARCODE");
  });

  it("shop users cannot create depot products", async () => {
    for (const user of ["sonapurAdmin", "rahim", "feniAdmin"] as const) {
      const c = await as(user);
      await fails(c.rpc("upsert_product", { p_id: null, p_owner_shop_id: DEPOT, p_name: "X", p_barcode: uniq(), p_unit: "pcs", p_purchase_price_paisa: 1, p_wholesale_price_paisa: 1, p_retail_price_paisa: 1 }), "NOT_PERMITTED");
      expect((await c.from("products").insert({ owner_shop_id: DEPOT, name: "X", purchase_price_paisa: 1, wholesale_price_paisa: 1, retail_price_paisa: 1 })).error).not.toBeNull();
    }
  });

  it("CSV import dry run writes nothing; apply creates products with opening stock", async () => {
    const depot = await as("depotAdmin");
    const barcode = uniq("CSV");
    const rows = [{ name: "Imported", barcode, unit: "pcs", purchase_price_paisa: "5000", wholesale_price_paisa: "5500", retail_price_paisa: "6000", reorder_level: "", opening_qty: "12" }];
    const dry = await ok<{ ok: boolean; applied: boolean }>(depot.rpc("import_products", { p_owner_shop_id: DEPOT, p_rows: rows, p_dry_run: true }));
    expect(dry).toMatchObject({ ok: true, applied: false });
    expect((await service().from("products").select("id").eq("barcode", barcode)).data).toEqual([]);
    await ok(depot.rpc("import_products", { p_owner_shop_id: DEPOT, p_rows: rows, p_dry_run: false }));
    const { data } = await service().from("products").select("id").eq("barcode", barcode).single();
    expect(await qty(DEPOT, data!.id)).toBe(12);
  });
});
