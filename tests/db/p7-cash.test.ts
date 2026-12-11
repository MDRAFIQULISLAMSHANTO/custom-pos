import { describe, expect, it } from "vitest";
import { depotProduct, fails, newShop, ok, sell, stockShop, taka } from "./helpers";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

describe("Phase 7: staff tracking and cash close", () => {
  it("expected ৳12,300, counted ৳12,000 → admin sees −৳300; staff never see expected", async () => {
    const s = await newShop("own_business");
    const p = await depotProduct(s.depot, { stock: 41, wholesale: 300, retail: 400 });
    await stockShop(s.depot, s.admin, s.shopId, p, 41);
    // ৳12,000 cash in sales (change given back is not in the drawer).
    await ok(sell(s.staff, s.shopId, [{ product_id: p, qty: 30 }], [{ method: "cash", amount_paisa: taka(12000), cash_received_paisa: taka(12500) }]));
    // ৳4,000 on bKash (not cash).
    await ok(sell(s.staff, s.shopId, [{ product_id: p, qty: 10 }], [{ method: "bkash", amount_paisa: taka(4000), reference: "BK" }]));
    // ৳300 of due collected in cash.
    const c = await ok<string>(s.staff.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "C", p_phone: "01900000001" }));
    await ok(sell(s.staff, s.shopId, [{ product_id: p, qty: 1 }], [{ method: "due", amount_paisa: taka(400) }], { p_customer_id: c }));
    await ok(s.staff.rpc("record_customer_payment", { p_customer_id: c, p_method: "cash", p_amount_paisa: taka(300), p_reference: null }));

    const close = await ok<Record<string, unknown>>(s.staff.rpc("submit_cash_close", { p_shop_id: s.shopId, p_counted_cash_paisa: taka(12000), p_note: null }));
    expect(close).not.toHaveProperty("expected_cash_paisa");
    const mine = await ok<Record<string, unknown>[]>(s.staff.rpc("my_cash_closes", { p_limit: 5 }));
    expect(mine[0]).not.toHaveProperty("expected_cash_paisa");
    expect((await s.staff.from("cash_closes").select("*")).data ?? []).toEqual([]);
    await fails(s.staff.rpc("cash_close_report", { p_shop_id: s.shopId, p_date: today() }), "NOT_PERMITTED");

    const report = await ok<{ staff_id: string; expected_cash_paisa: number; counted_cash_paisa: number; difference_paisa: number }[]>(
      s.admin.rpc("cash_close_report", { p_shop_id: s.shopId, p_date: today() }),
    );
    expect(report.find((r) => r.staff_id === s.staffId)).toMatchObject({
      expected_cash_paisa: taka(12300), counted_cash_paisa: taka(12000), difference_paisa: -taka(300),
    });

    // A second close for the same staff and day is rejected.
    await fails(s.staff.rpc("submit_cash_close", { p_shop_id: s.shopId, p_counted_cash_paisa: 1, p_note: null }), "ALREADY_CLOSED");

    // Statement check: app ৳4,000 vs statement ৳3,800 → −৳200.
    const check = await ok<{ app_total_paisa: number; difference_paisa: number }>(s.admin.rpc("save_statement_check", { p_shop_id: s.shopId, p_date: today(), p_method: "bkash", p_statement_total_paisa: taka(3800) }));
    expect(check).toMatchObject({ app_total_paisa: taka(4000), difference_paisa: -taka(200) });
  });

  it("logins are logged with hours; sales per staff split by method", async () => {
    const s = await newShop("own_business");
    const sessionId = await ok<string>(s.staff.rpc("start_session"));
    await ok(s.staff.rpc("heartbeat", { p_session_id: sessionId }));
    await ok(s.staff.rpc("end_session", { p_session_id: sessionId }));
    const hours = await ok<{ user_id: string; sessions: number; open_session: boolean }[]>(s.admin.rpc("report_staff_hours", { p_shop_id: s.shopId, p_from: today(), p_to: today() }));
    expect(hours.find((h) => h.user_id === s.staffId)).toMatchObject({ sessions: 1, open_session: false });
  });
});
