import { afterAll, describe, expect, it } from "vitest";
import { as, DEPOT, fails, ok, service, SONAPUR, taka, uniq } from "./helpers";

// Units of measure: a master list the depot admin keeps in Settings, like an ERP's
// UoM. A product's unit is picked from it; a renamed unit follows into every product.
// Runs against the seeded shops and removes whatever it creates.

const made = { units: [] as string[], products: [] as string[] };

afterAll(async () => {
  const db = service();
  if (made.products.length) {
    await db.from("product_price_history").delete().in("product_id", made.products);
    const { error } = await db.from("products").delete().in("id", made.products);
    if (error) throw new Error(error.message);
  }
  if (made.units.length) {
    const { error } = await db.from("units").delete().in("id", made.units);
    if (error) throw new Error(error.message);
  }
});

const product = (over: Record<string, unknown>) => ({
  p_id: null, p_owner_shop_id: DEPOT, p_name: uniq("Unit product "), p_barcode: uniq("UP"), p_unit: "pcs",
  p_purchase_price_paisa: taka(100), p_wholesale_price_paisa: taka(120), p_retail_price_paisa: taka(150),
  p_reorder_level: null, p_is_active: true, p_company_id: null, p_category_id: null, ...over,
});

const unitOf = async (id: string) => (await service().from("products").select("unit").eq("id", id).single()).data?.unit;

describe("Units of measure", () => {
  it("starts with the common units, and counter staff can read the list", async () => {
    const rows = await ok<{ name: string }[]>((await as("rahim")).from("units").select("name").eq("is_active", true));
    const names = rows.map((r) => r.name);
    for (const u of ["pcs", "kg", "g", "litre", "ml", "pack", "box", "dozen", "carton", "bottle", "bag"]) {
      expect(names).toContain(u);
    }
  });

  it("only the depot admin adds or renames one; blank and repeated names are refused", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("u");
    const id = await ok<string>(depot.rpc("save_unit", { p_id: null, p_name: `  ${name} `, p_is_active: true }));
    made.units.push(id);
    const { data } = await service().from("units").select("name, is_active").eq("id", id).single();
    expect(data).toEqual({ name, is_active: true });
    await fails(depot.rpc("save_unit", { p_id: null, p_name: name.toUpperCase(), p_is_active: true }), "DUPLICATE_NAME");
    await fails(depot.rpc("save_unit", { p_id: null, p_name: "   ", p_is_active: true }), "INVALID_NAME");
    await fails((await as("sonapurAdmin")).rpc("save_unit", { p_id: null, p_name: uniq("u"), p_is_active: true }), "NOT_PERMITTED");
    await fails((await as("rahim")).rpc("save_unit", { p_id: null, p_name: uniq("u"), p_is_active: true }), "NOT_PERMITTED");
    expect((await depot.from("units").insert({ name: uniq("u") })).error).not.toBeNull();
  });

  it("a product takes its unit from the list, in the list's spelling, and refuses one not on it", async () => {
    const depot = await as("depotAdmin");
    const id = await ok<string>(depot.rpc("upsert_product", product({ p_unit: " KG " })));
    made.products.push(id);
    expect(await unitOf(id)).toBe("kg");
    await fails(depot.rpc("upsert_product", product({ p_unit: uniq("nounit") })), "UNKNOWN_UNIT");
    // An own-business shop picks from the same list for its own products.
    const shop = await as("sonapurAdmin");
    const own = await ok<string>(shop.rpc("upsert_product", product({ p_owner_shop_id: SONAPUR, p_unit: "box" })));
    made.products.push(own);
    expect(await unitOf(own)).toBe("box");
    await fails(shop.rpc("upsert_product", product({ p_owner_shop_id: SONAPUR, p_unit: uniq("nounit") })), "UNKNOWN_UNIT");
  });

  it("renaming a unit renames it on every product that uses it", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("u");
    const unit = await ok<string>(depot.rpc("save_unit", { p_id: null, p_name: name, p_is_active: true }));
    made.units.push(unit);
    const id = await ok<string>(depot.rpc("upsert_product", product({ p_unit: name })));
    made.products.push(id);
    await ok(depot.rpc("save_unit", { p_id: unit, p_name: `${name}x`, p_is_active: true }));
    expect(await unitOf(id)).toBe(`${name}x`);
  });

  it("a unit no longer in use cannot go on a new product, but a product that has it keeps it", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("u");
    const unit = await ok<string>(depot.rpc("save_unit", { p_id: null, p_name: name, p_is_active: true }));
    made.units.push(unit);
    const args = product({ p_unit: name });
    const id = await ok<string>(depot.rpc("upsert_product", args));
    made.products.push(id);
    await ok(depot.rpc("save_unit", { p_id: unit, p_name: name, p_is_active: false }));
    await fails(depot.rpc("upsert_product", product({ p_unit: name })), "UNIT_INACTIVE");
    // Saved again unchanged (a price edit), the product keeps its unit.
    await ok(depot.rpc("upsert_product", { ...args, p_id: id, p_retail_price_paisa: taka(160) }));
    expect(await unitOf(id)).toBe(name);
  });

  it("a CSV import checks units in the dry run, row by row", async () => {
    const depot = await as("depotAdmin");
    const row = (unit: string) => ({
      name: uniq("Unit import "), barcode: uniq("UI"), unit, purchase_price_paisa: "1000",
      wholesale_price_paisa: "1200", retail_price_paisa: "1500", reorder_level: "", opening_qty: "0",
    });
    const result = await ok<{ ok: boolean; applied: boolean; rows: { error: string | null }[] }>(
      depot.rpc("import_products", { p_owner_shop_id: DEPOT, p_rows: [row("Litre"), row(uniq("nounit"))], p_dry_run: true }));
    expect(result.ok).toBe(false);
    expect(result.rows.map((r) => r.error)).toEqual([null, "UNKNOWN_UNIT"]);
  });
});
