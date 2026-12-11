import { beforeAll, describe, expect, it } from "vitest";
import { as, DEPOT, depotProduct, newShop, ok, sell, stockShop, taka } from "./helpers";

// The accounting app reads money that already moved; it never writes. These
// pin what counts as money in and out, by journal, to the paisa.

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
type Row = { journal: string; direction: string; amount_paisa: number; kind: string; ref: string | null; party: string | null };
type Pos = { journal: string; money_in: number; money_out: number; balance: number };

describe("money book", () => {
  let s: Awaited<ReturnType<typeof newShop>>;
  let p: string;
  const book = async (shopId = s.shopId, client = s.admin) =>
    (await ok<Row[]>(client.rpc("money_book", { p_shop_id: shopId, p_from: today(), p_to: today() }))).map((r) => ({ ...r, amount_paisa: Number(r.amount_paisa) }));

  beforeAll(async () => {
    s = await newShop("own_business");
    p = await depotProduct(s.depot, { cost: 300, wholesale: 400, retail: 500, stock: 20 });
    await stockShop(s.depot, s.admin, s.shopId, p, 10);
  });

  it("a cash sale of ৳500 is ৳500 cash in", async () => {
    await ok(sell(s.staff, s.shopId, [{ product_id: p, qty: 1 }], [{ method: "cash", amount_paisa: taka(500), cash_received_paisa: taka(500) }]));
    const sales = (await book()).filter((r) => r.kind === "sale");
    expect(sales).toHaveLength(1);
    expect(sales[0]).toMatchObject({ journal: "cash", direction: "in", amount_paisa: 50000 });
  });

  it("a sale put on due is not money in", async () => {
    const c = await ok<string>(s.staff.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Due Customer", p_phone: "01700000091" }));
    await ok(sell(s.staff, s.shopId, [{ product_id: p, qty: 1 }], [{ method: "due", amount_paisa: taka(500) }], { p_customer_id: c }));
    expect((await book()).filter((r) => r.kind === "sale")).toHaveLength(1);
  });

  it("an expense of ৳200 is cash out", async () => {
    await ok(s.admin.rpc("save_expense", { p_id: null, p_shop_id: s.shopId, p_category: "Tea", p_amount_paisa: taka(200), p_spent_on: today(), p_note: null }));
    const e = (await book()).filter((r) => r.kind === "expense");
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ journal: "cash", direction: "out", amount_paisa: 20000, party: "Tea" });
  });

  it("a shop's bKash payment to the depot is out for the shop and in for the depot", async () => {
    await ok(s.depot.rpc("record_shop_payment", { p_shop_id: s.shopId, p_method: "bkash", p_amount_paisa: taka(1000), p_reference: "BK-1", p_received_at: null, p_note: null }));
    const out = (await book()).filter((r) => r.kind === "paid_to_depot");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ journal: "bkash", direction: "out", amount_paisa: 100000 });
    const inn = (await book(DEPOT, s.depot)).filter((r) => r.kind === "depot_payment_received" && r.party === `Shop ${s.code}`);
    expect(inn).toHaveLength(1);
    expect(inn[0]).toMatchObject({ journal: "bkash", direction: "in", amount_paisa: 100000 });
  });

  it("money_position balances in minus out per journal, all five journals listed", async () => {
    const pos = (await ok<Pos[]>(s.admin.rpc("money_position", { p_shop_id: s.shopId }))).map((r) => ({
      journal: r.journal, money_in: Number(r.money_in), money_out: Number(r.money_out), balance: Number(r.balance),
    }));
    expect(pos.map((r) => r.journal)).toEqual(["cash", "bkash", "nagad", "rocket", "bank"]);
    expect(pos[0]).toEqual({ journal: "cash", money_in: 50000, money_out: 20000, balance: 30000 });
    expect(pos[1]).toEqual({ journal: "bkash", money_in: 0, money_out: 100000, balance: -100000 });
    expect(pos[2]).toEqual({ journal: "nagad", money_in: 0, money_out: 0, balance: 0 });
  });

  it("a shop cannot read another shop's book", async () => {
    const feni = await as("feniAdmin");
    expect(await book(s.shopId, feni)).toEqual([]);
  });
});
