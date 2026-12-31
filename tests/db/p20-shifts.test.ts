import { describe, expect, it } from "vitest";
import { depotProduct, fails, newShop, ok, sell, stockShop, taka } from "./helpers";

type Drawers = { required: boolean; drawers: { shift_id: string | null; mine: boolean; opening_cash_paisa: number | null }[] };
type Row = { id: string; opening_cash_paisa: number; counted_cash_paisa: number | null; expected_cash_paisa: number; difference_paisa: number | null };
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

async function shiftShop() {
  const s = await newShop("own_business");
  const p = await depotProduct(s.depot, { stock: 20, wholesale: 300, retail: 400 });
  await stockShop(s.depot, s.admin, s.shopId, p, 20);
  await ok(s.depot.rpc("set_business_rule", { p_key: "cash_shift_required", p_shop_id: s.shopId, p_value: true }));
  const cash = (qty: number) => sell(s.staff, s.shopId, [{ product_id: p, qty }], [{ method: "cash", amount_paisa: taka(400 * qty) }]);
  const report = () => ok<Row[]>(s.admin.rpc("shift_report", { p_shop_id: s.shopId, p_date: today() }));
  return { ...s, p, cash, report };
}

describe("Cash shifts", () => {
  it("no sale before the opening cash is counted; the difference is counted − (opening + cash sales)", async () => {
    const s = await shiftShop();
    await fails(s.cash(1), "SHIFT_REQUIRED");
    const id = await ok<string>(s.staff.rpc("start_shift", { p_shop_id: s.shopId, p_drawer_no: 1, p_opening_cash_paisa: taka(2000) }));
    await ok(s.cash(2));
    await ok(s.staff.rpc("close_shift", { p_shift_id: id, p_counted_cash_paisa: taka(2750) }));
    expect((await s.report())[0]).toMatchObject({ opening_cash_paisa: taka(2000), expected_cash_paisa: taka(2800), difference_paisa: -taka(50) });
    await fails(s.cash(1), "SHIFT_REQUIRED");
  });

  it("staff never see the expected cash", async () => {
    const s = await shiftShop();
    await ok(s.staff.rpc("start_shift", { p_shop_id: s.shopId, p_drawer_no: 1, p_opening_cash_paisa: 0 }));
    expect(JSON.stringify(await ok<Drawers>(s.staff.rpc("cash_drawers", { p_shop_id: s.shopId })))).not.toContain("expected");
    expect((await s.staff.from("cash_shifts").select("*")).data ?? []).toEqual([]);
    await fails(s.staff.rpc("shift_report", { p_shop_id: s.shopId, p_date: today() }), "NOT_PERMITTED");
  });

  it("one seller per drawer; a hand-over closes one shift and starts the next with the same count", async () => {
    const s = await shiftShop();
    const id = await ok<string>(s.staff.rpc("start_shift", { p_shop_id: s.shopId, p_drawer_no: 1, p_opening_cash_paisa: taka(100) }));
    await fails(s.admin.rpc("start_shift", { p_shop_id: s.shopId, p_drawer_no: 1, p_opening_cash_paisa: 0 }), "DRAWER_TAKEN");
    await ok(s.admin.rpc("take_over_shift", { p_shift_id: id, p_counted_cash_paisa: taka(90) }));
    const rows = await s.report();
    expect(rows.map((r) => [r.counted_cash_paisa, r.opening_cash_paisa])).toEqual([[taka(90), taka(100)], [null, taka(90)]]);
    await fails(s.cash(1), "SHIFT_REQUIRED");
  });

  it("a sale and a close at the same moment: the sale is in the expected cash or refused", async () => {
    const s = await shiftShop();
    const id = await ok<string>(s.staff.rpc("start_shift", { p_shop_id: s.shopId, p_drawer_no: 1, p_opening_cash_paisa: 0 }));
    const [sale] = await Promise.all([s.cash(1), s.admin.rpc("close_shift", { p_shift_id: id, p_counted_cash_paisa: 0 })]);
    if (sale.error) expect(sale.error.message).toContain("SHIFT_REQUIRED");
    expect((await s.report())[0]!.expected_cash_paisa).toBe(sale.error ? 0 : taka(400));
  });
});
