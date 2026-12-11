import { beforeAll, describe, expect, it } from "vitest";
import { as, depotProduct, fails, newShop, ok, sell, stockShop, taka } from "./helpers";

// The dashboard's payment mix across every shop the caller can read: null
// shop means all of them, and RLS, not the function, decides what "all" is.

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
type Mix = { method: string; amount_paisa: number; count: number };
const mix = async (client: Awaited<ReturnType<typeof as>>, shopId: string | null) => {
  const rows = await ok<Mix[]>(client.rpc("report_payments", { p_shop_id: shopId, p_from: today(), p_to: today() }));
  return Object.fromEntries(rows.map((r) => [r.method, Number(r.amount_paisa)]));
};

describe("payment mix across shops", () => {
  let a: Awaited<ReturnType<typeof newShop>>;
  let b: Awaited<ReturnType<typeof newShop>>;
  let pa: string;
  let pb: string;

  beforeAll(async () => {
    // Partnership shops: the depot sees their takings in full (own-business
    // shops only under D11 = everything).
    a = await newShop("partnership");
    b = await newShop("partnership");
    pa = await depotProduct(a.depot, { cost: 300, retail: 500, stock: 10 });
    pb = await depotProduct(a.depot, { cost: 200, retail: 300, stock: 10 });
    await stockShop(a.depot, a.admin, a.shopId, pa, 5);
    await stockShop(b.depot, b.admin, b.shopId, pb, 5);
  });

  it("null shop adds up every shop for the depot, to the paisa", async () => {
    const depot = await as("depotAdmin");
    const before = await mix(depot, null);
    await ok(sell(a.staff, a.shopId, [{ product_id: pa, qty: 1 }], [{ method: "cash", amount_paisa: taka(500), cash_received_paisa: taka(500) }]));
    await ok(sell(b.staff, b.shopId, [{ product_id: pb, qty: 1 }], [{ method: "bkash", amount_paisa: taka(300), reference: "BK1" }]));
    const after = await mix(depot, null);
    expect((after.cash ?? 0) - (before.cash ?? 0)).toBe(50000);
    expect((after.bkash ?? 0) - (before.bkash ?? 0)).toBe(30000);
  });

  it("a shop admin asking for every shop still sees only their own", async () => {
    const own = await mix(a.admin, a.shopId);
    const all = await mix(a.admin, null);
    expect(all).toEqual(own);
    expect(all.bkash ?? 0).toBe(0);
  });
});

describe("dashboard sales in one pass", () => {
  type Summary = {
    totals: { sales_paisa: number; gross_profit_paisa: number; bills: number };
    by_period: { period: string; sales_paisa: number }[];
    by_shop: { shop_id: string; sales_paisa: number; bills: number }[];
    top_products: { product_id: string; name: string; qty: number; sales_paisa: number }[];
    by_method: { method: string; amount_paisa: number }[];
  };
  let s: Awaited<ReturnType<typeof newShop>>;
  let p: string;

  beforeAll(async () => {
    s = await newShop("partnership");
    // The shop's cost is what the depot invoices it at: the wholesale price.
    p = await depotProduct(s.depot, { cost: 300, wholesale: 400, retail: 500, stock: 10 });
    await stockShop(s.depot, s.admin, s.shopId, p, 5);
    await ok(sell(s.staff, s.shopId, [{ product_id: p, qty: 2 }], [{ method: "cash", amount_paisa: taka(1000), cash_received_paisa: taka(1000) }]));
  });

  it("totals, the day, the shop and the product agree to the paisa", async () => {
    const d = await ok<Summary>(s.admin.rpc("dashboard_sales", { p_shop_id: s.shopId, p_from: today(), p_to: today(), p_group: "day" }));
    expect(d.totals).toEqual({ sales_paisa: 100000, gross_profit_paisa: 20000, bills: 1 });
    expect(d.by_period).toEqual([{ period: today(), sales_paisa: 100000 }]);
    expect(d.by_shop).toEqual([{ shop_id: s.shopId, sales_paisa: 100000, bills: 1 }]);
    expect(d.top_products).toEqual([expect.objectContaining({ product_id: p, qty: 2, sales_paisa: 100000 })]);
    expect(d.by_method).toEqual([{ method: "cash", amount_paisa: 100000 }]);
  });

  it("is for admins: staff are refused", async () => {
    await fails(s.staff.rpc("dashboard_sales", { p_shop_id: s.shopId, p_from: today(), p_to: today(), p_group: "day" }), "NOT_PERMITTED");
  });

  it("groups by month on request", async () => {
    const d = await ok<Summary>(s.admin.rpc("dashboard_sales", { p_shop_id: s.shopId, p_from: today(), p_to: today(), p_group: "month" }));
    expect(d.by_period).toEqual([{ period: today().slice(0, 7), sales_paisa: 100000 }]);
  });

  it("for every shop, the depot's by-shop list includes this one; another shop's admin sees none of it", async () => {
    const depot = await as("depotAdmin");
    const all = await ok<Summary>(depot.rpc("dashboard_sales", { p_shop_id: null, p_from: today(), p_to: today(), p_group: "day" }));
    expect(all.by_shop).toContainEqual({ shop_id: s.shopId, sales_paisa: 100000, bills: 1 });
    const other = await newShop("partnership");
    const theirs = await ok<Summary>(other.admin.rpc("dashboard_sales", { p_shop_id: s.shopId, p_from: today(), p_to: today(), p_group: "day" }));
    expect(theirs.totals.sales_paisa).toBe(0);
    expect(theirs.by_shop).toEqual([]);
    expect(theirs.by_method).toEqual([]);
    expect(theirs.top_products).toEqual([]);
  });
});
