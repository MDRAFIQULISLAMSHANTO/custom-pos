import { describe, expect, it } from "vitest";
import { addDaysToDate, todayDhaka } from "../../src/lib/dates";
import { as, DEPOT, fails, newShop, ok, service, taka, uniq } from "./helpers";

type Supplier = { id: string; name: string; due_paisa: number; bills: number; payment_terms_days: number | null };
type Ageing = {
  supplier_id: string; supplier_name: string; outstanding_paisa: number; not_due_paisa: number;
  d1_30_paisa: number; d31_60_paisa: number; d61_90_paisa: number; over_90_paisa: number; oldest_days: number;
};
type BillDue = {
  purchase_id: string; supplier_name: string; supplier_invoice_no: string | null;
  total_paisa: number; outstanding_paisa: number; due_date: string; days_overdue: number;
};
type Entry = { type: string; amount_paisa: number; balance_paisa: number; due_date: string | null; note: string | null };

/** A depot product, and a company purchase of it from a named supplier. */
async function buy(
  depot: Awaited<ReturnType<typeof as>>,
  supplierName: string,
  opts: { qty?: number; cost?: number; bill?: string | null } = {},
) {
  const { qty = 10, cost = 100, bill = uniq("B") } = opts;
  const productId = await ok<string>(depot.rpc("upsert_product", {
    p_id: null, p_owner_shop_id: DEPOT, p_name: uniq("Product "), p_barcode: uniq("BC"), p_unit: "pcs",
    p_purchase_price_paisa: taka(cost), p_wholesale_price_paisa: taka(cost * 1.2), p_retail_price_paisa: taka(cost * 1.5),
    p_reorder_level: null, p_is_active: true,
  }));
  const purchase = await ok<{ id: string; total_paisa: number }>(depot.rpc("create_purchase", {
    p_shop_id: DEPOT, p_supplier_name: supplierName, p_supplier_invoice_no: bill,
    p_items: [{ product_id: productId, qty, unit_cost_paisa: taka(cost) }],
  }));
  return { productId, purchase, bill };
}

const find = (rows: Ageing[], name: string) => rows.find((r) => r.supplier_name === name);

describe("Suppliers: ledger, dues by age, bills due and the duplicate-bill guard", () => {
  it("a purchase names its supplier, and the supplier gets a dated charge", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    const { purchase, bill } = await buy(depot, name, { qty: 4, cost: 250 });

    // The free-text name on the purchase became a real supplier row.
    const suppliers = await ok<Supplier[]>(depot.rpc("suppliers_list", { p_shop_id: DEPOT }));
    const s = suppliers.find((r) => r.name === name);
    expect(s).toBeDefined();
    expect(Number(s!.due_paisa)).toBe(taka(1000));
    expect(Number(s!.bills)).toBe(1);
    expect(Number(purchase.total_paisa)).toBe(taka(1000));

    const ledger = await ok<Entry[]>(depot.rpc("supplier_ledger_view", { p_supplier_id: s!.id }));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]!.type).toBe("purchase");
    expect(Number(ledger[0]!.amount_paisa)).toBe(taka(1000));
    expect(ledger[0]!.note).toBe(bill);
    // The default rule is 30 days.
    const { data: row } = await service().from("purchases").select("due_date, created_at").eq("id", purchase.id).single();
    const due = new Date(`${row!.due_date}T00:00:00+06:00`).getTime();
    const made = new Date(row!.created_at as string).getTime();
    expect(Math.round((due - made) / 86_400_000)).toBeGreaterThanOrEqual(29);
  });

  it("the same bill number from the same supplier is refused", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    const { productId } = await buy(depot, name);
    const bill = uniq("B");
    await ok(depot.rpc("create_purchase", {
      p_shop_id: DEPOT, p_supplier_name: name, p_supplier_invoice_no: bill,
      p_items: [{ product_id: productId, qty: 1, unit_cost_paisa: taka(100) }],
    }));

    await fails(depot.rpc("create_purchase", {
      p_shop_id: DEPOT, p_supplier_name: name, p_supplier_invoice_no: bill,
      p_items: [{ product_id: productId, qty: 1, unit_cost_paisa: taka(100) }],
    }), "DUPLICATE_BILL");

    // Case and padding are not a different bill.
    await fails(depot.rpc("create_purchase", {
      p_shop_id: DEPOT, p_supplier_name: name, p_supplier_invoice_no: `  ${bill.toLowerCase()} `,
      p_items: [{ product_id: productId, qty: 1, unit_cost_paisa: taka(100) }],
    }), "DUPLICATE_BILL");

    // Another supplier may well use the same numbering.
    await ok(depot.rpc("create_purchase", {
      p_shop_id: DEPOT, p_supplier_name: uniq("Supplier "), p_supplier_invoice_no: bill,
      p_items: [{ product_id: productId, qty: 1, unit_cost_paisa: taka(100) }],
    }));
  });

  it("a payment lowers what is owed, and voiding a purchase takes the bill off the books", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    const { purchase } = await buy(depot, name, { qty: 10, cost: 100 });
    const s = (await ok<Supplier[]>(depot.rpc("suppliers_list", { p_shop_id: DEPOT }))).find((r) => r.name === name)!;

    const paid = await ok<{ due_paisa: number }>(depot.rpc("record_supplier_payment", {
      p_supplier_id: s.id, p_method: "cash", p_amount_paisa: taka(400), p_reference: "V-1",
    }));
    expect(Number(paid.due_paisa)).toBe(taka(600));

    await ok(depot.rpc("void_purchase", { p_purchase_id: purchase.id, p_reason: "Wrong bill" }));
    const ledger = await ok<Entry[]>(depot.rpc("supplier_ledger_view", { p_supplier_id: s.id }));
    expect(ledger.map((e) => e.type)).toEqual(["purchase", "payment", "void"]);
    // Paid ৳400 against a bill that no longer stands: we are ৳400 in credit.
    expect(Number(ledger.at(-1)!.balance_paisa)).toBe(-taka(400));
  });

  it("dues are bucketed by age, oldest charge first", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    // ৳1,000 of stock bought today on 30-day terms: owed, but not due yet.
    await buy(depot, name, { qty: 10, cost: 100 });
    const s = (await ok<Supplier[]>(depot.rpc("suppliers_list", { p_shop_id: DEPOT }))).find((r) => r.name === name)!;

    // Two balances carried over from the paper books, each aged from its own
    // date. The ledger is append-only, so this is the only honest way in.
    await ok(depot.rpc("record_supplier_adjustment", {
      p_supplier_id: s.id, p_amount_paisa: taka(1000), p_note: "Old khata", p_as_of: "2026-01-01",
    }));
    await ok(depot.rpc("record_supplier_adjustment", {
      p_supplier_id: s.id, p_amount_paisa: taka(500), p_note: "Autumn khata", p_as_of: addDaysToDate(todayDhaka(), -45),
    }));

    const r = find(await ok<Ageing[]>(depot.rpc("supplier_dues_ageing", { p_shop_id: DEPOT })), name)!;
    expect(Number(r.outstanding_paisa)).toBe(taka(2500));
    // Each bucket is part of the whole, and the whole is the ledger balance.
    const sum = Number(r.not_due_paisa) + Number(r.d1_30_paisa) + Number(r.d31_60_paisa)
      + Number(r.d61_90_paisa) + Number(r.over_90_paisa);
    expect(sum).toBe(Number(r.outstanding_paisa));
    expect(Number(r.not_due_paisa)).toBe(taka(1000));
    expect(Number(r.d31_60_paisa)).toBe(taka(500));
    expect(Number(r.over_90_paisa)).toBe(taka(1000));
    expect(Number(r.oldest_days)).toBeGreaterThan(300);
  });

  it("a payment clears the oldest charge first, and a cleared supplier drops off the list", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    await buy(depot, name, { qty: 4, cost: 100 });
    const s = (await ok<Supplier[]>(depot.rpc("suppliers_list", { p_shop_id: DEPOT }))).find((r) => r.name === name)!;
    await ok(depot.rpc("record_supplier_adjustment", {
      p_supplier_id: s.id, p_amount_paisa: taka(1000), p_note: "Old khata", p_as_of: "2026-02-01",
    }));

    // ৳1,000 pays off the old charge exactly; only the ৳400 of stock bought
    // today is left, and that is not due yet.
    await ok(depot.rpc("record_supplier_payment", { p_supplier_id: s.id, p_method: "bank", p_amount_paisa: taka(1000) }));
    const r = find(await ok<Ageing[]>(depot.rpc("supplier_dues_ageing", { p_shop_id: DEPOT })), name)!;
    expect(Number(r.outstanding_paisa)).toBe(taka(400));
    expect(Number(r.not_due_paisa)).toBe(taka(400));
    expect(Number(r.over_90_paisa)).toBe(0);

    // Pay the rest and the supplier is no longer on the collections list.
    await ok(depot.rpc("record_supplier_payment", { p_supplier_id: s.id, p_method: "bank", p_amount_paisa: taka(400) }));
    expect(find(await ok<Ageing[]>(depot.rpc("supplier_dues_ageing", { p_shop_id: DEPOT })), name)).toBeUndefined();
  });

  it("bills due lists what falls due inside the window and what is already late", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    const { purchase, bill } = await buy(depot, name, { qty: 10, cost: 100 });
    const s = (await ok<Supplier[]>(depot.rpc("suppliers_list", { p_shop_id: DEPOT }))).find((r) => r.name === name)!;

    // 30-day terms, so it is not in this week's list yet.
    const week = await ok<BillDue[]>(depot.rpc("supplier_bills_due", { p_shop_id: DEPOT, p_days: 7 }));
    expect(week.find((b) => b.purchase_id === purchase.id)).toBeUndefined();
    // Looking 40 days ahead picks it up.
    const ahead = await ok<BillDue[]>(depot.rpc("supplier_bills_due", { p_shop_id: DEPOT, p_days: 40 }));
    const found = ahead.find((b) => b.purchase_id === purchase.id)!;
    expect(found.supplier_invoice_no).toBe(bill);
    expect(Number(found.outstanding_paisa)).toBe(taka(1000));
    expect(Number(found.days_overdue)).toBe(0);

    // A part payment leaves the rest standing on the same bill.
    await ok(depot.rpc("record_supplier_payment", { p_supplier_id: s.id, p_method: "cash", p_amount_paisa: taka(250) }));
    const after = (await ok<BillDue[]>(depot.rpc("supplier_bills_due", { p_shop_id: DEPOT, p_days: 40 })))
      .find((b) => b.purchase_id === purchase.id)!;
    expect(Number(after.outstanding_paisa)).toBe(taka(750));

    // Paid in full, it leaves the list.
    await ok(depot.rpc("record_supplier_payment", { p_supplier_id: s.id, p_method: "cash", p_amount_paisa: taka(750) }));
    expect((await ok<BillDue[]>(depot.rpc("supplier_bills_due", { p_shop_id: DEPOT, p_days: 40 })))
      .find((b) => b.purchase_id === purchase.id)).toBeUndefined();
  });

  it("a supplier's own terms override the rule", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    const { id } = await ok<{ id: string }>(depot.rpc("save_supplier", {
      p_shop_id: DEPOT, p_name: name, p_phone: "01710000000", p_payment_terms_days: 7,
    }));
    const { purchase } = await buy(depot, name, { qty: 1, cost: 100 });

    const { data: row } = await service().from("purchases").select("due_date, created_at, supplier_id").eq("id", purchase.id).single();
    expect(row!.supplier_id).toBe(id);
    const days = Math.round(
      (new Date(`${row!.due_date}T00:00:00+06:00`).getTime() - new Date(row!.created_at as string).getTime()) / 86_400_000,
    );
    expect(days).toBeLessThanOrEqual(7);
    expect(days).toBeGreaterThanOrEqual(6);
  });

  it("two suppliers cannot share a name at one shop, and the guards hold", async () => {
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    await ok(depot.rpc("save_supplier", { p_shop_id: DEPOT, p_name: name }));
    await fails(depot.rpc("save_supplier", { p_shop_id: DEPOT, p_name: ` ${name.toUpperCase()} ` }), "DUPLICATE_CODE");
    await fails(depot.rpc("save_supplier", { p_shop_id: DEPOT, p_name: "  " }), "NOT_FOUND");

    const s = (await ok<Supplier[]>(depot.rpc("suppliers_list", { p_shop_id: DEPOT }))).find((r) => r.name === name)!;
    await fails(depot.rpc("record_supplier_payment", { p_supplier_id: s.id, p_method: "cash", p_amount_paisa: 0 }), "INVALID_AMOUNT");
    await fails(depot.rpc("record_supplier_adjustment", { p_supplier_id: s.id, p_amount_paisa: taka(10), p_note: "" }), "INVALID_AMOUNT");
    // An opening balance cannot be dated in the future, or the ageing lies.
    await fails(depot.rpc("record_supplier_adjustment", {
      p_supplier_id: s.id, p_amount_paisa: taka(10), p_note: "Later", p_as_of: "2099-01-01",
    }), "INVALID_AMOUNT");
  });

  it("an own-business shop keeps its own suppliers, and nobody else sees them", async () => {
    const shop = await newShop("own_business");
    const depot = await as("depotAdmin");
    const name = uniq("Supplier ");
    const { id } = await ok<{ id: string }>(shop.admin.rpc("save_supplier", { p_shop_id: shop.shopId, p_name: name }));

    // Its own admin sees it; another shop's admin does not; the row does exist.
    const own = await shop.admin.from("suppliers").select("id").eq("id", id);
    expect((own.data ?? []).map((r) => r.id)).toEqual([id]);
    const feni = await (await as("feniAdmin")).from("suppliers").select("id").eq("id", id);
    expect(feni.data ?? []).toEqual([]);
    const truth = await service().from("suppliers").select("id").eq("id", id);
    expect((truth.data ?? []).length).toBe(1);

    // Staff never see supplier money at all.
    const staff = await shop.staff.from("suppliers").select("id").eq("id", id);
    expect(staff.data ?? []).toEqual([]);

    // A partnership shop does not buy, so it cannot keep suppliers.
    await fails((await as("feniAdmin")).rpc("save_supplier", { p_shop_id: "10000000-0000-4000-b000-000000000002", p_name: uniq("S ") }), "NOT_PERMITTED");
    // And one shop's admin cannot touch another shop's list.
    await fails(shop.admin.rpc("save_supplier", { p_shop_id: DEPOT, p_name: uniq("S ") }), "NOT_PERMITTED");
    await fails(shop.admin.rpc("supplier_dues_ageing", { p_shop_id: DEPOT }), "NOT_PERMITTED");
    // D11: by default the depot sees only its own products at an own-business
    // shop, so its supplier bills stay the shop's own business.
    await fails(depot.rpc("supplier_dues_ageing", { p_shop_id: shop.shopId }), "NOT_PERMITTED");
  });
});
