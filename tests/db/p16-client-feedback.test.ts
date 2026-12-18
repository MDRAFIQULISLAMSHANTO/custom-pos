import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { as, depotProduct, fails, newShop, ok, service, stockShop, taka, uniq } from "./helpers";

// Client notes pages 6–7 (docs/superpowers/plans/2026-12-18-client-feedback.md):
// companies, taking old due at the counter, store credit, gift vouchers.

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

type Checkout = {
  id: string; bill_no: number; total_paisa: number; duplicate: boolean;
  balance_before_paisa: number | null; account_paid_paisa: number; balance_after_paisa: number | null;
};

async function setup() {
  const shop = await newShop("own_business");
  const p = await depotProduct(shop.depot, { stock: 30, cost: 250, wholesale: 300, retail: 400 });
  // The shop buys at the depot's wholesale price: its cost is ৳300 a piece.
  await stockShop(shop.depot, shop.admin, shop.shopId, p, 30);
  const customer = await ok<string>(shop.admin.rpc("upsert_customer", {
    p_id: null, p_shop_id: shop.shopId, p_name: uniq("Cust "), p_phone: "01711111111", p_due_limit_paisa: null,
  }));
  return { ...shop, p, customer };
}

async function balance(customerId: string) {
  const { data } = await service().from("customer_ledger_entries").select("amount_paisa").eq("customer_id", customerId);
  return (data ?? []).reduce((a: number, r: { amount_paisa: number }) => a + Number(r.amount_paisa), 0);
}

function checkout(client: SupabaseClient, shopId: string, args: {
  customer?: string | null; items: { product_id: string; qty: number; is_incentive?: boolean }[];
  payments: unknown[]; account?: { method: string; amount_paisa: number; reference?: string } | null; clientRef?: string | null;
}) {
  return client.rpc("checkout", {
    p_shop_id: shopId, p_customer_id: args.customer ?? null, p_price_type: "retail", p_approval_id: null,
    p_items: args.items, p_payments: args.payments, p_account_payment: args.account ?? null,
    p_client_ref: args.clientRef ?? null, p_note: null,
  });
}

describe("Client feedback: companies", () => {
  it("the client's three companies exist and anyone signed in can read them", async () => {
    const staff = await as("rahim");
    const names = (await ok<{ name: string }[]>(staff.from("companies").select("name"))).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["Unani Company", "Genuine Chemical Company", "Genuine Herbal Company"]));
  });

  it("only the depot admin adds or renames a company", async () => {
    const depot = await as("depotAdmin");
    const admin = await as("sonapurAdmin");
    const name = uniq("Co ");
    const id = await ok<string>(depot.rpc("save_company", { p_id: null, p_name: name, p_is_active: true }));
    await ok(depot.rpc("save_company", { p_id: id, p_name: `${name} Ltd`, p_is_active: true }));
    await fails(admin.rpc("save_company", { p_id: null, p_name: uniq("Co "), p_is_active: true }), "NOT_PERMITTED");
    await fails(depot.rpc("save_company", { p_id: null, p_name: `${name} Ltd`, p_is_active: true }), "DUPLICATE_NAME");
  });

  it("stock by company: 10 pieces at ৳100 → saleable 10, value ৳1,000", async () => {
    const depot = await as("depotAdmin");
    const company = await ok<string>(depot.rpc("save_company", { p_id: null, p_name: uniq("Co "), p_is_active: true }));
    const id = await ok<string>(depot.rpc("upsert_product", {
      p_id: null, p_owner_shop_id: "10000000-0000-4000-b000-000000000000", p_name: uniq("Product "), p_barcode: uniq("BC"),
      p_unit: "pcs", p_purchase_price_paisa: taka(100), p_wholesale_price_paisa: taka(120), p_retail_price_paisa: taka(150),
      p_reorder_level: null, p_is_active: true, p_company_id: company,
    }));
    await ok(depot.rpc("create_purchase", { p_shop_id: "10000000-0000-4000-b000-000000000000", p_supplier_name: "Co", p_supplier_invoice_no: uniq(), p_items: [{ product_id: id, qty: 10, unit_cost_paisa: taka(100) }] }));
    const rows = await ok<{ company_id: string; products: number; saleable_qty: number; value_paisa: number }[]>(
      depot.rpc("stock_by_company", { p_shop_id: "10000000-0000-4000-b000-000000000000" }));
    expect(rows.find((r) => r.company_id === company)).toEqual(expect.objectContaining({ products: 1, saleable_qty: 10, value_paisa: taka(1000) }));
  });
});

describe("Client feedback: old due taken at the counter", () => {
  it("checkout never reads or locks another shop's customer, even on a replayed bill", async () => {
    const a = await setup();
    const b = await setup();
    // b's customer owes ৳400; a's counter must not learn that.
    await ok(checkout(b.admin, b.shopId, { customer: b.customer, items: [{ product_id: b.p, qty: 1 }], payments: [{ method: "due", amount_paisa: taka(400) }] }));
    const ref = crypto.randomUUID();
    const items = [{ product_id: a.p, qty: 1 }];
    await ok(checkout(a.admin, a.shopId, { items, payments: [{ method: "cash", amount_paisa: taka(400) }], clientRef: ref }));
    await fails(checkout(a.admin, a.shopId, { customer: b.customer, items, payments: [{ method: "cash", amount_paisa: taka(400) }], clientRef: ref }), "NOT_FOUND");
    await fails(checkout(a.admin, a.shopId, { customer: b.customer, items, payments: [{ method: "cash", amount_paisa: taka(400) }] }), "NOT_FOUND");
  });

  it("due ৳800; bill ৳400 cash plus ৳500 toward the old due → due ৳300, one transaction, payment linked to the bill", async () => {
    const s = await setup();
    await ok(checkout(s.staff, s.shopId, { customer: s.customer, items: [{ product_id: s.p, qty: 2 }], payments: [{ method: "due", amount_paisa: taka(800) }] }));
    const r = await ok<Checkout>(checkout(s.staff, s.shopId, {
      customer: s.customer, items: [{ product_id: s.p, qty: 1 }],
      payments: [{ method: "cash", amount_paisa: taka(400), cash_received_paisa: taka(1000) }],
      account: { method: "cash", amount_paisa: taka(500) },
    }));
    expect(r).toEqual(expect.objectContaining({ total_paisa: taka(400), balance_before_paisa: taka(800), account_paid_paisa: taka(500), balance_after_paisa: taka(300) }));
    expect(await balance(s.customer)).toBe(taka(300));
    const { data: pay } = await service().from("customer_payments").select("amount_paisa, sale_id").eq("customer_id", s.customer).single();
    expect(pay).toEqual({ amount_paisa: taka(500), sale_id: r.id });
  });

  it("paying more than the old due keeps the rest as credit (balance −৳200)", async () => {
    const s = await setup();
    await ok(checkout(s.staff, s.shopId, { customer: s.customer, items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "due", amount_paisa: taka(400) }] }));
    const r = await ok<Checkout>(checkout(s.staff, s.shopId, {
      customer: s.customer, items: [{ product_id: s.p, qty: 1 }],
      payments: [{ method: "cash", amount_paisa: taka(400) }], account: { method: "cash", amount_paisa: taka(600) },
    }));
    expect(r.balance_after_paisa).toBe(taka(-200));
    expect(await balance(s.customer)).toBe(taka(-200));
  });

  it("a bill cannot both go on due and pay toward the account; a walk-in has no account", async () => {
    const s = await setup();
    await fails(checkout(s.staff, s.shopId, {
      customer: s.customer, items: [{ product_id: s.p, qty: 1 }],
      payments: [{ method: "due", amount_paisa: taka(400) }], account: { method: "cash", amount_paisa: taka(100) },
    }), "ACCOUNT_PAYMENT_WITH_DUE");
    await fails(checkout(s.staff, s.shopId, {
      items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "cash", amount_paisa: taka(400) }],
      account: { method: "cash", amount_paisa: taka(100) },
    }), "CUSTOMER_REQUIRED");
  });

  it("a retried checkout (same client ref) does not take the account payment twice", async () => {
    const s = await setup();
    await ok(checkout(s.staff, s.shopId, { customer: s.customer, items: [{ product_id: s.p, qty: 2 }], payments: [{ method: "due", amount_paisa: taka(800) }] }));
    const ref = crypto.randomUUID();
    const args = { customer: s.customer, items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "cash", amount_paisa: taka(400) }], account: { method: "cash", amount_paisa: taka(300) }, clientRef: ref };
    await ok(checkout(s.staff, s.shopId, args));
    const again = await ok<Checkout>(checkout(s.staff, s.shopId, args));
    expect(again.duplicate).toBe(true);
    expect(await balance(s.customer)).toBe(taka(500));
  });
});

describe("Client feedback: store credit", () => {
  it("over-paying needs the credit flag; with it the extra becomes credit", async () => {
    const s = await setup();
    await fails(s.staff.rpc("record_customer_payment", { p_customer_id: s.customer, p_method: "cash", p_amount_paisa: taka(100), p_reference: null }), "OVERPAYMENT");
    const r = await ok<{ due_paisa: number }>(s.staff.rpc("record_customer_payment", { p_customer_id: s.customer, p_method: "cash", p_amount_paisa: taka(300), p_reference: null, p_allow_credit: true }));
    expect(r.due_paisa).toBe(taka(-300));
  });

  it("credit ৳300 pays part of a ৳400 bill, and is then gone: it is never counted twice", async () => {
    const s = await setup();
    await ok(s.staff.rpc("record_customer_payment", { p_customer_id: s.customer, p_method: "cash", p_amount_paisa: taka(300), p_reference: null, p_allow_credit: true }));
    await ok(checkout(s.staff, s.shopId, {
      customer: s.customer, items: [{ product_id: s.p, qty: 1 }],
      payments: [{ method: "credit", amount_paisa: taka(300) }, { method: "cash", amount_paisa: taka(100) }],
    }));
    expect(await balance(s.customer)).toBe(0);
    const msg = await fails(checkout(s.staff, s.shopId, {
      customer: s.customer, items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "credit", amount_paisa: taka(400) }],
    }), "INSUFFICIENT_CREDIT");
    expect(msg).toContain("available=0");
    await fails(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "credit", amount_paisa: taka(400) }] }), "CUSTOMER_REQUIRED");
  });

  it("a return refunded to the account with no due leaves the customer in credit", async () => {
    const s = await setup();
    const sale = await ok<{ id: string }>(checkout(s.staff, s.shopId, { customer: s.customer, items: [{ product_id: s.p, qty: 2 }], payments: [{ method: "cash", amount_paisa: taka(800) }] }));
    const { data: item } = await service().from("sale_items").select("id").eq("sale_id", sale.id).single();
    const req = await ok<{ id: string }>(s.staff.rpc("request_customer_return", { p_sale_id: sale.id, p_items: [{ sale_item_id: item!.id, qty: 1, condition: "good" }], p_refund_method: "due_reduction", p_note: null }));
    await ok(s.admin.rpc("decide_customer_return", { p_return_id: req.id, p_approve: true, p_note: null }));
    expect(await balance(s.customer)).toBe(taka(-400));
  });
});

describe("Client feedback: gift vouchers", () => {
  it("a shop admin issues a ৳500 voucher; staff and other shops cannot", async () => {
    const s = await setup();
    const v = await ok<{ id: string; code: string; amount_paisa: number }>(s.admin.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(500), p_expires_on: null, p_note: null }));
    expect(v.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(v.amount_paisa).toBe(taka(500));
    await fails(s.staff.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(500), p_expires_on: null, p_note: null }), "NOT_PERMITTED");
    const other = await as("sonapurAdmin");
    await fails(other.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(500), p_expires_on: null, p_note: null }), "NOT_PERMITTED");
    const { data: seen } = await other.from("vouchers").select("id").eq("id", v.id);
    expect(seen).toEqual([]);
  });

  it("a ৳500 voucher pays a ৳400 bill once; the second try is refused", async () => {
    const s = await setup();
    const v = await ok<{ id: string; code: string }>(s.admin.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(500), p_expires_on: null, p_note: null }));
    const check = await ok<{ status: string; amount_paisa: number }>(s.staff.rpc("check_voucher", { p_shop_id: s.shopId, p_code: v.code.toLowerCase() }));
    expect(check).toEqual(expect.objectContaining({ status: "issued", amount_paisa: taka(500) }));
    const sale = await ok<{ id: string }>(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: v.code }] }));
    const { data: used } = await service().from("vouchers").select("status, redeemed_sale_id").eq("id", v.id).single();
    expect(used).toEqual({ status: "redeemed", redeemed_sale_id: sale.id });
    await fails(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: v.code }] }), "VOUCHER_USED");
  });

  it("a return refunds only what the bill took in money, never the voucher part", async () => {
    const s = await setup();
    const v = await ok<{ code: string }>(s.admin.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(400), p_expires_on: null, p_note: null }));
    // Two pieces at ৳400: ৳400 from the voucher, ৳400 in cash.
    const sale = await ok<{ id: string }>(checkout(s.staff, s.shopId, { customer: s.customer, items: [{ product_id: s.p, qty: 2 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: v.code }, { method: "cash", amount_paisa: taka(400) }] }));
    const { data: item } = await service().from("sale_items").select("id").eq("sale_id", sale.id).single();
    const ask = async (method: string) => ok<{ id: string }>(s.staff.rpc("request_customer_return", { p_sale_id: sale.id, p_items: [{ sale_item_id: item!.id, qty: 1, condition: "good" }], p_refund_method: method, p_note: null }));
    // The cash half comes back once.
    await ok(s.admin.rpc("decide_customer_return", { p_return_id: (await ask("cash")).id, p_approve: true, p_note: null }));
    // The voucher half is never money: not as cash, not as credit.
    const second = await ask("due_reduction");
    const msg = await fails(s.admin.rpc("decide_customer_return", { p_return_id: second.id, p_approve: true, p_note: null }), "REFUND_EXCEEDS_PAID");
    expect(msg).toContain("max=0");
    expect(await balance(s.customer)).toBe(0);
  });

  it("a voucher cannot pay more than its value, after expiry, once voided, or at another shop", async () => {
    const s = await setup();
    const small = await ok<{ code: string }>(s.admin.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(300), p_expires_on: null, p_note: null }));
    const msg = await fails(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: small.code }] }), "VOUCHER_AMOUNT");
    expect(msg).toContain(`value=${taka(300)}`);

    const old = await ok<{ id: string; code: string }>(s.admin.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(400), p_expires_on: "2099-01-01", p_note: null }));
    await service().from("vouchers").update({ expires_on: "2020-01-01" }).eq("id", old.id);
    await fails(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: old.code }] }), "VOUCHER_EXPIRED");

    const voided = await ok<{ id: string; code: string }>(s.admin.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(400), p_expires_on: null, p_note: null }));
    await ok(s.admin.rpc("void_voucher", { p_id: voided.id }));
    await fails(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: voided.code }] }), "VOUCHER_VOID");

    const elsewhere = await newShop("own_business");
    const theirs = await ok<{ code: string }>(elsewhere.admin.rpc("issue_voucher", { p_shop_id: elsewhere.shopId, p_amount_paisa: taka(400), p_expires_on: null, p_note: null }));
    await fails(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: theirs.code }] }), "VOUCHER_NOT_FOUND");
  });

  it("vouchers and credit are not money: the day book skips them and P&L shows the voucher cost", async () => {
    const s = await setup();
    const v = await ok<{ code: string }>(s.admin.rpc("issue_voucher", { p_shop_id: s.shopId, p_amount_paisa: taka(400), p_expires_on: null, p_note: null }));
    await ok(s.staff.rpc("record_customer_payment", { p_customer_id: s.customer, p_method: "cash", p_amount_paisa: taka(400), p_reference: null, p_allow_credit: true }));
    await ok(checkout(s.staff, s.shopId, { items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "voucher", amount_paisa: taka(400), reference: v.code }] }));
    await ok(checkout(s.staff, s.shopId, { customer: s.customer, items: [{ product_id: s.p, qty: 1 }], payments: [{ method: "credit", amount_paisa: taka(400) }] }));
    const book = await ok<{ journal: string; kind: string; amount_paisa: number }[]>(s.admin.rpc("money_book", { p_shop_id: s.shopId, p_from: today(), p_to: today() }));
    expect(book.filter((b) => b.kind === "sale")).toEqual([]);
    expect(book.filter((b) => b.kind === "due_collected").map((b) => Number(b.amount_paisa))).toEqual([taka(400)]);
    const pnl = await ok<{ sales_paisa: number; vouchers_paisa: number; gross_profit_paisa: number; net_profit_paisa: number }>(
      s.admin.rpc("shop_pnl", { p_shop_id: s.shopId, p_from: today(), p_to: today() }));
    // Two bills of ৳400 at a cost of ৳300 each: gross ৳200; the ৳400 voucher is a cost.
    expect(pnl).toEqual(expect.objectContaining({ sales_paisa: taka(800), gross_profit_paisa: taka(200), vouchers_paisa: taka(400), net_profit_paisa: taka(-200) }));
  });
});
