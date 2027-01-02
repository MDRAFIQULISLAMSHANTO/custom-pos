import { describe, expect, it } from "vitest";
import { depotProduct, newShop, ok, qty, sell, service, stockShop, taka } from "./helpers";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

describe("Phase 10: reports, monitoring, stock counts", () => {
  it("received 100, returned 5, sold 80, counted 12 → missing 3 at average cost; approve adjusts", async () => {
    const s = await newShop("own_business");
    const p = await depotProduct(s.depot, { stock: 100, cost: 100, wholesale: 120, retail: 150 });
    await stockShop(s.depot, s.admin, s.shopId, p, 100);
    await ok(s.admin.rpc("create_shop_return", { p_shop_id: s.shopId, p_items: [{ product_id: p, qty: 5, condition: "good" }], p_note: null }));
    await ok(sell(s.staff, s.shopId, [{ product_id: p, qty: 80 }], [{ method: "cash", amount_paisa: taka(150 * 80) }]));

    const count = await ok<string>(s.admin.rpc("start_stock_count", { p_shop_id: s.shopId, p_note: null }));
    for (let i = 0; i < 12; i++) await ok(s.admin.rpc("set_count_item", { p_count_id: count, p_product_id: p, p_qty: 1, p_add: true }));
    await ok(s.admin.rpc("submit_stock_count", { p_count_id: count }));
    const report = await ok<{ product_id: string; received_qty: number; returned_qty: number; sold_qty: number; expected_qty: number; counted_qty: number; missing_qty: number; missing_value_paisa: number }[]>(
      s.admin.rpc("stock_count_report", { p_count_id: count }),
    );
    expect(report.find((r) => r.product_id === p)).toMatchObject({
      received_qty: 100, returned_qty: 5, sold_qty: 80, expected_qty: 15, counted_qty: 12, missing_qty: 3, missing_value_paisa: taka(360),
    });
    const staff = await ok<{ user_id: string }[]>(s.admin.rpc("stock_count_staff", { p_count_id: count }));
    expect(Array.isArray(staff)).toBe(true);
    await ok(s.admin.rpc("decide_stock_count", { p_count_id: count, p_approve: true, p_note: "Counted again, same number" }));
    expect(await qty(s.shopId, p)).toBe(12);
  });

  it("a report total equals the sum of its source rows (random bills)", async () => {
    const s = await newShop("own_business");
    const products = await Promise.all([1, 2, 3].map((i) => depotProduct(s.depot, { stock: 50, wholesale: 100 * i, retail: 130 * i })));
    for (const p of products) await stockShop(s.depot, s.admin, s.shopId, p, 50);
    const retail = [130, 260, 390];
    for (let bill = 0; bill < 12; bill++) {
      const lines = products.map((p, i) => ({ p, i, n: Math.floor(Math.random() * 3) })).filter((l) => l.n > 0);
      if (!lines.length) continue;
      const total = lines.reduce((a, l) => a + taka(retail[l.i]!) * l.n, 0);
      await ok(sell(s.staff, s.shopId, lines.map((l) => ({ product_id: l.p, qty: l.n })), [{ method: "cash", amount_paisa: total }]));
    }
    const rows = await ok<{ sales_paisa: number; cogs_paisa: number; bills: number }[]>(s.admin.rpc("report_sales", { p_shop_id: s.shopId, p_from: today(), p_to: today(), p_group: "day" }));
    const { data: items } = await service().from("sale_items").select("line_total_paisa, qty, unit_cost_paisa, sale_id").eq("shop_id", s.shopId);
    const sum = (items ?? []).reduce((a: number, r: { line_total_paisa: number }) => a + r.line_total_paisa, 0);
    const cogs = (items ?? []).reduce((a: number, r: { qty: number; unit_cost_paisa: number }) => a + r.qty * r.unit_cost_paisa, 0);
    expect(rows.reduce((a, r) => a + Number(r.sales_paisa), 0)).toBe(sum);
    expect(rows.reduce((a, r) => a + Number(r.cogs_paisa), 0)).toBe(cogs);
    const { data: sales } = await service().from("sales").select("total_paisa").eq("shop_id", s.shopId);
    expect((sales ?? []).reduce((a: number, r: { total_paisa: number }) => a + r.total_paisa, 0)).toBe(sum);
  });
});
