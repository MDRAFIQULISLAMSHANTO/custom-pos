import { describe, expect, it } from "vitest";
import { addDaysToDate, todayDhaka } from "../../src/lib/dates";
import { as, depotProduct, fails, newShop, ok, service, shopDue, stockShop, taka } from "./helpers";

type Charge = { id: string; due_date: string; amount_paisa: number; outstanding_paisa: number; days_overdue: number; note: string | null };
type Ageing = {
  shop_name: string; outstanding_paisa: number; not_due_paisa: number;
  d1_30_paisa: number; d31_60_paisa: number; d61_90_paisa: number; over_90_paisa: number; oldest_days: number;
};

// Business days are Dhaka days (CLAUDE.md rule 6): a UTC date is a day behind after midnight in Dhaka.
const daysAgo = (n: number) => addDaysToDate(todayDhaka(), -n);

describe("Collections: due dates, allocation and dues ageing", () => {
  it("an invoice charge is dated by the terms snapshotted on the invoice", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    const p = await depotProduct(depot, { stock: 10, wholesale: 120 });
    await stockShop(depot, shop.admin, shop.shopId, p, 5);

    const charges = await ok<Charge[]>(depot.rpc("shop_open_charges", { p_shop_id: shop.shopId }));
    expect(charges).toHaveLength(1);
    expect(charges[0]!.amount_paisa).toBe(taka(600));
    expect(charges[0]!.outstanding_paisa).toBe(taka(600));
    // 30 days by default, so nothing is overdue the day it arrives.
    expect(charges[0]!.days_overdue).toBe(0);
    const due = new Date(charges[0]!.due_date).getTime();
    const today = new Date(todayDhaka()).getTime();
    expect(Math.round((due - today) / 86_400_000)).toBe(30);
  });

  it("a payment clears the oldest due first and leaves the rest part-paid", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    // Three old balances: 75, 61 and 47 days old.
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(18000), p_as_of: daysAgo(75), p_note: "INV-311" }));
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(22000), p_as_of: daysAgo(61), p_note: "INV-327" }));
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(25000), p_as_of: daysAgo(47), p_note: "INV-342" }));
    expect(await shopDue(shop.shopId)).toBe(taka(65000));

    await ok(depot.rpc("record_shop_payment", { p_shop_id: shop.shopId, p_method: "bank", p_amount_paisa: taka(50000), p_reference: "BANK-1", p_received_at: null, p_note: null }));

    const charges = await ok<Charge[]>(depot.rpc("shop_open_charges", { p_shop_id: shop.shopId }));
    // The two oldest are cleared outright; the third keeps ৳15,000 owing.
    expect(charges).toHaveLength(1);
    expect(charges[0]!.note).toBe("INV-342");
    expect(charges[0]!.outstanding_paisa).toBe(taka(15000));
    expect(charges[0]!.days_overdue).toBe(47);
  });

  it("dues are aged in five steps from the due date", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    for (const [days, amount] of [[0, 11000], [10, 7500], [45, 5500], [75, 5000], [120, 3000]] as const) {
      await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(amount), p_as_of: daysAgo(days), p_note: `${days}d` }));
    }
    const [a] = await ok<Ageing[]>(depot.rpc("shop_dues_ageing", { p_shop_id: shop.shopId }));
    expect(a).toMatchObject({
      outstanding_paisa: taka(32000),
      not_due_paisa: taka(11000),
      d1_30_paisa: taka(7500),
      d31_60_paisa: taka(5500),
      d61_90_paisa: taka(5000),
      over_90_paisa: taka(3000),
      oldest_days: 120,
    });
    // The buckets must account for every paisa outstanding.
    expect(a!.not_due_paisa + a!.d1_30_paisa + a!.d31_60_paisa + a!.d61_90_paisa + a!.over_90_paisa)
      .toBe(a!.outstanding_paisa);
  });

  it("a shop with nothing owing is left out of the ageing report", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    const rows = await ok<Ageing[]>(depot.rpc("shop_dues_ageing", { p_shop_id: shop.shopId }));
    expect(rows).toEqual([]);
  });

  it("a return credit is applied to the oldest due, like a payment", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    const p = await depotProduct(depot, { stock: 20, wholesale: 120 });
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(500), p_as_of: daysAgo(90), p_note: "old" }));
    await stockShop(depot, shop.admin, shop.shopId, p, 10); // + ৳1,200 charge

    await ok(shop.admin.rpc("create_shop_return", {
      p_shop_id: shop.shopId,
      p_items: [{ product_id: p, qty: 5, condition: "good" }],
      p_note: null,
    }));
    // R2 credits ৳600, which clears the ৳500 opening balance first.
    const charges = await ok<Charge[]>(depot.rpc("shop_open_charges", { p_shop_id: shop.shopId }));
    expect(charges).toHaveLength(1);
    expect(charges[0]!.outstanding_paisa).toBe(taka(1100));
  });

  it("a payment can be allocated by hand to the invoices the shop ticks", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(1000), p_as_of: daysAgo(60), p_note: "old" }));
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(2000), p_as_of: daysAgo(10), p_note: "new" }));
    const pay = await ok<{ id: string }>(depot.rpc("record_shop_payment", { p_shop_id: shop.shopId, p_method: "cash", p_amount_paisa: taka(500), p_reference: null, p_received_at: null, p_note: null }));

    // Oldest-first put it all on "old"; the depot moves it onto "new" instead.
    const newCharge = (await ok<Charge[]>(depot.rpc("shop_open_charges", { p_shop_id: shop.shopId })))
      .find((c) => c.note === "new")!;
    await ok(depot.rpc("allocate_shop_payment", {
      p_payment_id: pay.id,
      p_items: [{ charge_entry_id: newCharge.id, amount_paisa: taka(500) }],
    }));

    const after = await ok<Charge[]>(depot.rpc("shop_open_charges", { p_shop_id: shop.shopId }));
    expect(after.find((c) => c.note === "old")!.outstanding_paisa).toBe(taka(1000));
    expect(after.find((c) => c.note === "new")!.outstanding_paisa).toBe(taka(1500));
  });

  it("an allocation cannot exceed the charge, nor the payment being applied", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(1000), p_as_of: daysAgo(5), p_note: "only" }));
    const pay = await ok<{ id: string }>(depot.rpc("record_shop_payment", { p_shop_id: shop.shopId, p_method: "cash", p_amount_paisa: taka(200), p_reference: null, p_received_at: null, p_note: null }));
    const charge = (await ok<Charge[]>(depot.rpc("shop_open_charges", { p_shop_id: shop.shopId })))[0]!;

    // More than the charge still owes: the charge is checked first.
    await fails(depot.rpc("allocate_shop_payment", {
      p_payment_id: pay.id,
      p_items: [{ charge_entry_id: charge.id, amount_paisa: taka(5000) }],
    }), "OVERPAYMENT");
    // Within the charge, but more than this ৳200 payment can cover.
    await fails(depot.rpc("allocate_shop_payment", {
      p_payment_id: pay.id,
      p_items: [{ charge_entry_id: charge.id, amount_paisa: taka(500) }],
    }), "PAYMENT_MISMATCH");
  });

  it("an opening balance is refused without a date in the past", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    await fails(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(100), p_as_of: daysAgo(-5), p_note: null }), "INVALID_AMOUNT");
    await fails(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: 0, p_as_of: daysAgo(1), p_note: null }), "INVALID_AMOUNT");
  });

  it("only the depot admin writes opening balances and allocations", async () => {
    const shop = await newShop("own_business", { signOff: false });
    await fails(shop.admin.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: 100, p_as_of: daysAgo(1), p_note: null }), "NOT_PERMITTED");
  });

  it("a shop reads its own allocations and no one else's", async () => {
    const shop = await newShop("own_business", { signOff: false });
    const depot = await as("depotAdmin");
    await ok(depot.rpc("record_opening_balance", { p_shop_id: shop.shopId, p_amount_paisa: taka(400), p_as_of: daysAgo(3), p_note: null }));
    await ok(depot.rpc("record_shop_payment", { p_shop_id: shop.shopId, p_method: "cash", p_amount_paisa: taka(400), p_reference: null, p_received_at: null, p_note: null }));

    const mine = await ok<{ id: string }[]>(shop.admin.from("shop_ledger_allocations").select("id, amount_paisa"));
    expect(mine).toHaveLength(1);

    const other = await as("feniAdmin");
    // Feni has payments of its own, so this looks for the other shop's row by its id.
    const seen = await ok<{ id: string }[]>(other.from("shop_ledger_allocations").select("id"));
    expect(seen.map((r) => r.id)).not.toContain(mine[0]!.id);
    // The service role sees the one true row, so the shop's view is a filter,
    // not an empty table.
    const all = await ok<unknown[]>(service().from("shop_ledger_allocations").select("id"));
    expect(all.length).toBeGreaterThanOrEqual(1);
  });
});
