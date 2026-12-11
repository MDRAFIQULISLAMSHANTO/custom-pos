import { beforeAll, describe, expect, it } from "vitest";
import { as, depotProduct, newShop, ok, sell, stockShop, taka } from "./helpers";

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
