import { beforeAll, describe, expect, it } from "vitest";
import { todayDhaka } from "@/lib/dates";
import { DEPOT, as, depotProduct, fails, newShop, ok, qty, sell, service, shopDue, stockShop, taka, uniq } from "./helpers";

const day = (n: number) => new Date(Date.parse(`${todayDhaka()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

let s: Awaited<ReturnType<typeof newShop>>;
let product: string;

beforeAll(async () => {
  s = await newShop("own_business");
  product = await depotProduct(s.depot, { cost: 100, wholesale: 120, retail: 150, stock: 200 });
  await stockShop(s.depot, s.admin, s.shopId, product, 50);
}, 180_000);

describe("a purchase records its bill, pay-by date and what was paid", () => {
  const buy = (over: Record<string, unknown>) => s.depot.rpc("create_purchase", {
    p_shop_id: DEPOT, p_supplier_name: "QA Co", p_supplier_invoice_no: uniq("B"), p_received_on: day(0), p_note: null,
    p_items: [{ product_id: product, qty: 10, unit_cost_paisa: taka(100) }], p_paid_paisa: 0, p_paid_from: null, p_pay_by: null, ...over,
  });
  const open = async (name: string) => Object.fromEntries(
    (await ok<{ supplier_name: string; supplier_invoice_no: string; outstanding_paisa: number }[]>(s.depot.rpc("supplier_bills_due", { p_shop_id: DEPOT, p_days: 9999 })))
      .filter((r) => r.supplier_name === name).map((r) => [r.supplier_invoice_no, Number(r.outstanding_paisa)]));

  it("refuses a bill with no supplier, no number, a future date or too much money", async () => {
    await fails(buy({ p_supplier_name: " " }), "SUPPLIER_REQUIRED");
    await fails(buy({ p_supplier_invoice_no: " " }), "BILL_NO_REQUIRED");
    await fails(buy({ p_received_on: day(1) }), "INVALID_DATE");
    await fails(buy({ p_pay_by: day(-1) }), "INVALID_DATE");
    await fails(buy({ p_paid_paisa: 100 }), "INVALID_METHOD");
    await fails(buy({ p_paid_paisa: taka(1000) + 1, p_paid_from: "cash" }), "OVERPAYMENT");
  });

  it("takes money paid with the bill off that bill, not off the oldest one", async () => {
    const name = uniq("QA Co ");
    await ok(buy({ p_supplier_name: name, p_supplier_invoice_no: "A", p_received_on: day(-3), p_pay_by: day(10) }));
    await ok(buy({ p_supplier_name: name, p_supplier_invoice_no: "B", p_paid_paisa: taka(200), p_paid_from: "rocket", p_pay_by: day(20) }));
    expect(await open(name)).toEqual({ A: taka(1000), B: taka(800) });
  });
});

describe("a delivery not yet received can be cancelled", () => {
  const send = (n: number) => ok<{ id: string }>(s.depot.rpc("create_depot_invoice", { p_shop_id: s.shopId, p_items: [{ product_id: product, qty: n }] }));

  it("puts the stock and the due back, once", async () => {
    const [stock, due] = [await qty(DEPOT, product), await shopDue(s.shopId)];
    const inv = await send(5);
    const cancel = (client = s.depot, reason = "Wrong shop") => client.rpc("cancel_depot_invoice", { p_invoice_id: inv.id, p_goods_at: "on_way", p_reason: reason });
    await fails(cancel(s.admin), "NOT_PERMITTED");
    await fails(cancel(s.depot, " "), "REASON_REQUIRED");
    await ok(cancel());
    expect([await qty(DEPOT, product), await shopDue(s.shopId)]).toEqual([stock, due]);
    await fails(cancel(), "INVOICE_CANCELLED");
    await fails(s.admin.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [] }), "INVOICE_CANCELLED");
  });

  it("refuses once the shop has the goods", async () => {
    const inv = await send(1);
    await ok(s.admin.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [] }));
    await fails(s.depot.rpc("cancel_depot_invoice", { p_invoice_id: inv.id, p_goods_at: "depot", p_reason: "Late" }), "ALREADY_RECEIVED");
  });
});

it("splits a return into good, damaged and refused, and credits the good only", async () => {
  const before = { depot: await qty(DEPOT, product), damaged: await qty(DEPOT, product, "damaged"), shop: await qty(s.shopId, product), due: await shopDue(s.shopId) };
  const ret = await ok<{ id: string }>(s.admin.rpc("create_shop_return", { p_shop_id: s.shopId, p_items: [{ product_id: product, qty: 10, condition: "good" }] }));
  const { data: item } = await service().from("shop_return_items").select("id").eq("return_id", ret.id).single();
  const inspect = (restock: number, damaged: number, rejected: number) => s.depot.rpc("inspect_return", {
    p_return_id: ret.id, p_items: [{ item_id: item!.id, restock_qty: restock, damaged_qty: damaged, rejected_qty: rejected }], p_damaged_credit: false,
  });
  await fails(inspect(5, 3, 3), "INVALID_QTY");
  await ok(inspect(5, 3, 2));
  expect({ depot: await qty(DEPOT, product), damaged: await qty(DEPOT, product, "damaged"), shop: await qty(s.shopId, product), due: await shopDue(s.shopId) })
    .toEqual({ depot: before.depot + 5, damaged: before.damaged + 3, shop: before.shop - 8, due: before.due - taka(600) });
});

it("an empty count box is not counted, and only counted stock changes", async () => {
  const other = await depotProduct(s.depot, { stock: 10 });
  await stockShop(s.depot, s.admin, s.shopId, other, 4);
  const count = await ok<string>(s.admin.rpc("start_stock_count", { p_shop_id: s.shopId, p_note: null }));
  const set = (id: string, n: number | null) => ok<number | null>(s.admin.rpc("set_count_item", { p_count_id: count, p_product_id: id, p_qty: n, p_add: false }));
  const have = await qty(s.shopId, product);
  await set(product, have - 1);
  expect(await set(other, 0)).toBe(0);
  expect(await set(other, null)).toBeNull();
  await ok(s.admin.rpc("submit_stock_count", { p_count_id: count }));
  await fails(s.admin.rpc("decide_stock_count", { p_count_id: count, p_approve: true, p_note: null }), "REASON_REQUIRED");
  await ok(s.admin.rpc("decide_stock_count", { p_count_id: count, p_approve: true, p_note: "Missing, no reason found" }));
  expect([await qty(s.shopId, product), await qty(s.shopId, other)]).toEqual([have - 1, 4]);
});

describe("cash expenses from the drawer", () => {
  const expense = (client: typeof s.admin, amount: number, drawer: boolean | null, id: string | null = null) => client.rpc("save_expense", {
    p_id: id, p_shop_id: s.shopId, p_category: "Tea", p_amount_paisa: taka(amount), p_spent_on: todayDhaka(), p_note: null, p_from_drawer: drawer,
  });
  const expected = async () => (await ok<{ expected_cash_paisa: number; expenses_paisa: number }[]>(s.admin.rpc("shift_report", { p_shop_id: s.shopId, p_date: todayDhaka() })))
    .map((r) => [Number(r.expected_cash_paisa), Number(r.expenses_paisa)]);
  const rule = (key: string, value: boolean) => ok(s.depot.rpc("set_business_rule", { p_key: key, p_shop_id: s.shopId, p_value: value }));

  it("stays off until the depot turns the option on, then lowers the expected cash", async () => {
    await rule("cash_shift_required", true);
    await fails(expense(s.admin, 5, true), "NOT_PERMITTED");
    await rule("expenses_from_drawer", true);
    await fails(expense(s.admin, 5, true), "SHIFT_REQUIRED");
    await ok(s.staff.rpc("start_shift", { p_shop_id: s.shopId, p_drawer_no: 1, p_opening_cash_paisa: taka(1000) }));
    const id = await ok<string>(expense(s.admin, 30, true));
    await ok(expense(s.admin, 7, false));
    expect(await expected()).toEqual([[taka(970), taka(30)]]);
    await ok(s.admin.rpc("void_expense", { p_id: id }));
    expect(await expected()).toEqual([[taka(1000), 0]]);
  });
});

it("profit and loss adds up over the shops the reader may see", async () => {
  await ok(sell(s.staff, s.shopId, [{ product_id: product, qty: 2 }], [{ method: "cash", amount_paisa: taka(300) }]));
  const range = { p_from: day(-30), p_to: day(0) };
  const own = await ok<Record<string, number>>(s.admin.rpc("shops_pnl", { p_shop_id: s.shopId, ...range }));
  const single = await ok<Record<string, number>>(s.admin.rpc("shop_pnl", { p_shop_id: s.shopId, ...range }));
  expect(own.sales_paisa).toBe(taka(300));
  expect(own.net_profit_paisa).toBe(single.net_profit_paisa);
  expect(await ok(s.admin.rpc("shops_pnl", { p_shop_id: null, ...range }))).toMatchObject({ net_profit_paisa: own.net_profit_paisa });
  await fails(s.staff.rpc("shops_pnl", { p_shop_id: null, ...range }), "NOT_PERMITTED");
  await ok((await as("depotAdmin")).rpc("shops_pnl", { p_shop_id: null, ...range }));
});
