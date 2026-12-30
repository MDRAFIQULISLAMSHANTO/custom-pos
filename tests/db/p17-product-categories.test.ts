import { afterAll, describe, expect, it } from "vitest";
import { as, DEPOT, fails, ok, service, SONAPUR, taka, uniq } from "./helpers";

// Product categories: the depot admin keeps the list, every product may carry
// one, the counter filters by it and Reports adds sales up by it.
// Runs against the seeded shops and removes whatever it creates.

const made = { categories: [] as string[], products: [] as string[] };

afterAll(async () => {
  const db = service();
  if (made.products.length) {
    await db.from("product_price_history").delete().in("product_id", made.products);
    const { error } = await db.from("products").delete().in("id", made.products);
    if (error) throw new Error(error.message);
  }
  if (made.categories.length) {
    const { error } = await db.from("categories").delete().in("id", made.categories);
    if (error) throw new Error(error.message);
  }
});

const product = (over: Record<string, unknown>) => ({
  p_id: null, p_owner_shop_id: DEPOT, p_name: uniq("Cat product "), p_barcode: uniq("CP"), p_unit: "pcs",
  p_purchase_price_paisa: taka(100), p_wholesale_price_paisa: taka(120), p_retail_price_paisa: taka(150),
  p_reorder_level: null, p_is_active: true, p_company_id: null, ...over,
});

describe("Product categories", () => {
  it("counter staff read the list, and demo products carry one", async () => {
    const staff = await as("rahim");
    const rows = await ok<{ name: string; categories: { name: string } | null }[]>(
      staff.from("products").select("name, categories(name)").in("barcode", ["8901000000011", "8901000000035", "8901000000127"]).order("barcode"));
    expect(rows.map((r) => [r.name, r.categories?.name ?? null])).toEqual([
      ["Soybean Oil 1L", "Oil & ghee"],
      ["Miniket Rice 5kg", "Rice, flour & pulses"],
      ["Gift Mug (promo)", null],
    ]);
  });

  it("only the depot admin adds or renames one; blank and repeated names are refused", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Cat ");
    const id = await ok<string>(depot.rpc("save_category", { p_id: null, p_name: `  ${name} `, p_is_active: true }));
    made.categories.push(id);
    await ok(depot.rpc("save_category", { p_id: id, p_name: `${name} B`, p_is_active: false }));
    const { data } = await service().from("categories").select("name, is_active").eq("id", id).single();
    expect(data).toEqual({ name: `${name} B`, is_active: false });
    await fails(depot.rpc("save_category", { p_id: null, p_name: `${name} b`.toUpperCase(), p_is_active: true }), "DUPLICATE_NAME");
    await fails(depot.rpc("save_category", { p_id: null, p_name: "   ", p_is_active: true }), "INVALID_NAME");
    await fails((await as("sonapurAdmin")).rpc("save_category", { p_id: null, p_name: uniq("Cat "), p_is_active: true }), "NOT_PERMITTED");
    await fails((await as("rahim")).rpc("save_category", { p_id: null, p_name: uniq("Cat "), p_is_active: true }), "NOT_PERMITTED");
    expect((await depot.from("categories").insert({ name: uniq("Cat ") })).error).not.toBeNull();
  });

  it("a product is saved with a category, can change it, and can have none", async () => {
    const depot = await as("depotAdmin");
    const category = await ok<string>(depot.rpc("save_category", { p_id: null, p_name: uniq("Cat "), p_is_active: true }));
    made.categories.push(category);
    const args = product({ p_category_id: category });
    const id = await ok<string>(depot.rpc("upsert_product", args));
    made.products.push(id);
    const saved = async () => (await service().from("products").select("category_id").eq("id", id).single()).data?.category_id;
    expect(await saved()).toBe(category);
    await ok(depot.rpc("upsert_product", { ...args, p_id: id, p_category_id: null }));
    expect(await saved()).toBeNull();
    await fails(depot.rpc("upsert_product", { ...args, p_id: id, p_category_id: "00000000-0000-4000-a000-00000000dead" }), "NOT_FOUND");
  });

  // Found in the full check: a price update by CSV cleared the product's company
  // and category, switched stopped products on again, and doubled goods without a barcode.
  it("a CSV import keeps what the file does not say, and can set category and company by name", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Cat ");
    const category = await ok<string>(depot.rpc("save_category", { p_id: null, p_name: name, p_is_active: true }));
    made.categories.push(category);
    const { data: company } = await service().from("companies").select("id, name").order("created_at").limit(1).single();
    const args = product({ p_category_id: category, p_company_id: company!.id, p_is_active: false });
    const id = await ok<string>(depot.rpc("upsert_product", args));
    const bare = product({ p_barcode: "", p_category_id: category });
    const bareId = await ok<string>(depot.rpc("upsert_product", bare));
    made.products.push(id, bareId);
    const row = (over: Record<string, unknown>) => ({ unit: "pcs", purchase_price_paisa: "10000", wholesale_price_paisa: "12000", retail_price_paisa: "16000", reorder_level: "", opening_qty: "0", ...over });
    const load = (rows: unknown[], dry: boolean) => ok<{ ok: boolean; rows: { error: string | null; action: string }[] }>(
      depot.rpc("import_products", { p_owner_shop_id: DEPOT, p_rows: rows, p_dry_run: dry }));
    const saved = async (pid: string) => (await service().from("products").select("retail_price_paisa, category_id, company_id, is_active").eq("id", pid).single()).data;

    // Prices only: company, category and "inactive" stay, and no second product appears.
    const rows = [row({ name: args.p_name, barcode: args.p_barcode }), row({ name: bare.p_name, barcode: "" })];
    expect((await load(rows, true)).rows.map((r) => r.action)).toEqual(["update", "update"]);
    await load(rows, false);
    expect(await saved(id)).toEqual({ retail_price_paisa: 16000, category_id: category, company_id: company!.id, is_active: false });
    const { data: same } = await service().from("products").select("id").eq("name", bare.p_name);
    expect(same).toEqual([{ id: bareId }]);

    // By name, in any case; a name nobody made is refused, as is a barcode a spreadsheet rounded.
    const fresh = { name: uniq("Cat product "), barcode: uniq("CP") };
    await load([row({ ...fresh, category: name.toUpperCase(), company: company!.name })], false);
    const { data: created } = await service().from("products").select("id, category_id, company_id").eq("barcode", fresh.barcode).single();
    made.products.push(created!.id);
    expect(created).toMatchObject({ category_id: category, company_id: company!.id });
    const bad = await load([row({ name: "X", barcode: uniq("CP"), category: "No such" }), row({ name: "Y", barcode: uniq("CP"), company: "No such" }), row({ name: "Z", barcode: "8.901E+12" })], true);
    expect(bad.ok).toBe(false);
    expect(bad.rows.map((r) => r.error)).toEqual(["UNKNOWN_CATEGORY", "UNKNOWN_COMPANY", "ROUNDED_BARCODE"]);
  });

  it("sales by category add up to the bills, to the paisa", async () => {
    const day = (back: number) => new Date(Date.now() - back * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
    const args = { p_shop_id: SONAPUR, p_from: day(29), p_to: day(1) };
    const rows = await ok<{ category_name: string | null; sold_qty: number; sales_paisa: number }[]>(
      (await as("sonapurAdmin")).rpc("report_category_sales", args));
    const { data: bills } = await service().from("sales").select("total_paisa, items_qty").eq("shop_id", SONAPUR).gte("business_date", args.p_from).lte("business_date", args.p_to);
    expect(bills!.length).toBeGreaterThan(0);
    expect(rows.reduce((a, r) => a + Number(r.sales_paisa), 0)).toBe(bills!.reduce((a, b) => a + Number(b.total_paisa), 0));
    expect(rows.reduce((a, r) => a + Number(r.sold_qty), 0)).toBe(bills!.reduce((a, b) => a + Number(b.items_qty), 0));
    expect(rows.map((r) => r.category_name)).toContain("Rice, flour & pulses");
    // Another shop's figures stay out of reach.
    expect(await ok<unknown[]>((await as("feniAdmin")).rpc("report_category_sales", args))).toEqual([]);
  });
});
