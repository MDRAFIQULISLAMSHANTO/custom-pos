import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysToDate, todayDhaka } from "../../src/lib/dates";
import { as, DEPOT, depotProduct, fails, FENI, newShop, ok, sell, service, stockShop, taka, uniq } from "./helpers";

// Promo campaigns (client request, 2026-12-19). The depot runs a campaign for
// any or all shops, an own-business shop for itself. At the counter a code
// takes a percent (with an optional cap) or a fixed amount off the bill, or
// off the items of chosen categories, on retail bills only, never off a free
// gift. A campaign can have dates, a total number of uses and a once-per-
// customer limit. The discount is spread over the discounted lines to the paisa,
// so every report that adds up line totals shows what the shop really took.

type Shop = Awaited<ReturnType<typeof newShop>>;
type Sale = { id: string; bill_no: number; total_paisa: number };

const code = () => uniq("P").replace(/[^a-z0-9]/g, "").toUpperCase().slice(0, 20);
const today = () => todayDhaka();

let s: Shop;
let p150: string; // retail ৳150
let p100: string; // retail ৳100, in the test category
let p35: string; // retail ৳35
let category: string;

function campaign(client: SupabaseClient, owner: string, over: Record<string, unknown> = {}) {
  const c = (over.p_code as string | undefined) ?? code();
  return client.rpc("save_promo_campaign", {
    p_id: null, p_owner_shop_id: owner, p_name: `Campaign ${c}`, p_code: c, p_kind: "percent", p_percent: 10,
    p_amount_paisa: null, p_max_discount_paisa: null, p_min_bill_paisa: null, p_all_shops: false,
    p_shop_ids: [s.shopId], p_category_ids: [], p_starts_on: today(), p_ends_on: null, p_max_uses: null,
    p_once_per_customer: false, p_is_active: true, ...over,
  });
}
async function newCampaign(client: SupabaseClient, owner: string, over: Record<string, unknown> = {}) {
  const c = code();
  const id = await ok<string>(campaign(client, owner, { p_code: c, ...over }));
  return { id, code: c };
}
const cash = (paisa: number) => [{ method: "cash", amount_paisa: paisa }];
const check = (client: SupabaseClient, shopId: string, promo: string, items: unknown[], extra: Record<string, unknown> = {}) =>
  client.rpc("check_promo", { p_shop_id: shopId, p_code: promo, p_customer_id: null, p_price_type: "retail", p_items: items, ...extra });
const lines = async (saleId: string) => {
  const { data } = await service().from("sale_items").select("product_id, qty, unit_price_paisa, discount_paisa, line_total_paisa, is_incentive").eq("sale_id", saleId);
  return (data ?? []) as { product_id: string; qty: number; unit_price_paisa: number; discount_paisa: number; line_total_paisa: number; is_incentive: boolean }[];
};
const saleRow = async (id: string) => {
  const { data } = await service().from("sales").select("total_paisa, discount_paisa, promo_code, promo_campaign_id").eq("id", id).single();
  return data as { total_paisa: number; discount_paisa: number; promo_code: string | null; promo_campaign_id: string | null };
};

beforeAll(async () => {
  s = await newShop("own_business");
  [p150, p100, p35] = await Promise.all([
    depotProduct(s.depot, { stock: 60, retail: 150 }),
    depotProduct(s.depot, { stock: 60, retail: 100 }),
    depotProduct(s.depot, { stock: 60, retail: 35 }),
  ]);
  category = await ok<string>(s.depot.rpc("save_category", { p_id: null, p_name: uniq("Promo cat "), p_is_active: true }));
  await service().from("products").update({ category_id: category }).eq("id", p100);
  await stockShop(s.depot, s.admin, s.shopId, p150, 40);
  await stockShop(s.depot, s.admin, s.shopId, p100, 40);
  await stockShop(s.depot, s.admin, s.shopId, p35, 40);
}, 180_000);

describe("Phase 18: promo campaigns", () => {
  it("10% off, at most ৳20: 2 × ৳150 → ৳20 off, the bill is ৳280, and lines and bill agree to the paisa", async () => {
    const c = await newCampaign(s.depot, DEPOT, { p_max_discount_paisa: taka(20) });
    const items = [{ product_id: p150, qty: 2 }];
    const quote = await ok<{ discount_paisa: number; code: string; name: string }>(check(s.staff, s.shopId, c.code.toLowerCase(), items));
    expect(quote.discount_paisa).toBe(taka(20));
    expect(quote.code).toBe(c.code);

    // Paying the price before the discount is refused: the bill is ৳280 now.
    await fails(sell(s.staff, s.shopId, items, cash(taka(300)), { p_promo_code: c.code }), "PAYMENT_MISMATCH");
    const sale = await ok<Sale>(sell(s.staff, s.shopId, items, cash(taka(280)), { p_promo_code: ` ${c.code.toLowerCase()} ` }));
    expect(sale.total_paisa).toBe(taka(280));
    expect(await saleRow(sale.id)).toMatchObject({ total_paisa: taka(280), discount_paisa: taka(20), promo_code: c.code, promo_campaign_id: c.id });
    const [line] = await lines(sale.id);
    expect(line).toMatchObject({ qty: 2, unit_price_paisa: taka(150), discount_paisa: taka(20), line_total_paisa: taka(280) });
  });

  it("a discount is spread over the lines by value, to the paisa: ৳10 over ৳150 + ৳100 + ৳35 → 526 + 351 + 123 paisa", async () => {
    const c = await newCampaign(s.depot, DEPOT, { p_kind: "fixed", p_percent: null, p_amount_paisa: taka(10) });
    const items = [{ product_id: p150, qty: 1 }, { product_id: p100, qty: 1 }, { product_id: p35, qty: 1 }];
    const sale = await ok<Sale>(sell(s.staff, s.shopId, items, cash(taka(275)), { p_promo_code: c.code }));
    expect(sale.total_paisa).toBe(taka(275));
    const got = await lines(sale.id);
    const by = (id: string) => got.find((l) => l.product_id === id)!;
    expect([by(p150).discount_paisa, by(p100).discount_paisa, by(p35).discount_paisa]).toEqual([526, 351, 123]);
    expect([by(p150).line_total_paisa, by(p100).line_total_paisa, by(p35).line_total_paisa]).toEqual([14474, 9649, 3377]);
    expect(got.reduce((a, l) => a + l.line_total_paisa, 0)).toBe(taka(275));
  });

  it("a minimum bill: ৳50 off from ৳200 → a ৳150 bill is refused, a ৳300 bill pays ৳250", async () => {
    const c = await newCampaign(s.depot, DEPOT, { p_kind: "fixed", p_percent: null, p_amount_paisa: taka(50), p_min_bill_paisa: taka(200) });
    await fails(check(s.staff, s.shopId, c.code, [{ product_id: p150, qty: 1 }]), `PROMO_MIN_BILL: min=${taka(200)}`);
    const sale = await ok<Sale>(sell(s.staff, s.shopId, [{ product_id: p150, qty: 2 }], cash(taka(250)), { p_promo_code: c.code }));
    expect(sale.total_paisa).toBe(taka(250));
  });

  it("a category campaign discounts only that category's items, never a free gift; a bill without them is refused", async () => {
    const c = await newCampaign(s.depot, DEPOT, { p_percent: 20, p_category_ids: [category] });
    const items = [{ product_id: p100, qty: 1 }, { product_id: p150, qty: 1 }, { product_id: p100, qty: 1, is_incentive: true }];
    const quote = await ok<{ discount_paisa: number }>(check(s.staff, s.shopId, c.code, items));
    expect(quote.discount_paisa).toBe(taka(20));
    const sale = await ok<Sale>(sell(s.staff, s.shopId, items, cash(taka(230)), { p_promo_code: c.code }));
    const got = await lines(sale.id);
    expect(got.find((l) => l.product_id === p100 && !l.is_incentive)).toMatchObject({ discount_paisa: taka(20), line_total_paisa: taka(80) });
    expect(got.find((l) => l.product_id === p150)).toMatchObject({ discount_paisa: 0, line_total_paisa: taka(150) });
    expect(got.find((l) => l.is_incentive)).toMatchObject({ discount_paisa: 0, line_total_paisa: 0 });
    await fails(check(s.staff, s.shopId, c.code, [{ product_id: p150, qty: 1 }]), "PROMO_NOT_APPLICABLE");
  });

  it("codes work on retail bills only", async () => {
    const c = await newCampaign(s.depot, DEPOT);
    await fails(check(s.staff, s.shopId, c.code, [{ product_id: p150, qty: 1 }], { p_price_type: "wholesale" }), "PROMO_RETAIL_ONLY");
    const approval = await ok<{ ok: boolean; approval_id: string }>(s.admin.rpc("approve_wholesale", { p_shop_id: s.shopId, p_pin: null }));
    await fails(sell(s.admin, s.shopId, [{ product_id: p150, qty: 1 }], cash(taka(120)),
      { p_price_type: "wholesale", p_approval_id: approval.approval_id, p_promo_code: c.code }), "PROMO_RETAIL_ONLY");
  });

  it("dates and pausing: not started, ended and paused codes are refused; a resumed one works", async () => {
    const one = [{ product_id: p150, qty: 1 }];
    const later = await newCampaign(s.depot, DEPOT, { p_starts_on: addDaysToDate(today(), 1) });
    await fails(check(s.staff, s.shopId, later.code, one), "PROMO_NOT_STARTED");
    const ended = await newCampaign(s.depot, DEPOT, { p_starts_on: addDaysToDate(today(), -5), p_ends_on: addDaysToDate(today(), -1) });
    await fails(check(s.staff, s.shopId, ended.code, one), "PROMO_EXPIRED");
    const paused = await newCampaign(s.depot, DEPOT);
    await ok(s.depot.rpc("set_promo_active", { p_id: paused.id, p_active: false }));
    await fails(check(s.staff, s.shopId, paused.code, one), "PROMO_PAUSED");
    await ok(s.depot.rpc("set_promo_active", { p_id: paused.id, p_active: true }));
    await ok(check(s.staff, s.shopId, paused.code, one));
    await fails(check(s.staff, s.shopId, "NOSUCHCODE", one), "PROMO_NOT_FOUND");
  });

  it("use limits: a 1-use code is used up; once per saved customer; walk-in customers are not counted", async () => {
    const one = [{ product_id: p35, qty: 1 }];
    const single = await newCampaign(s.depot, DEPOT, { p_kind: "fixed", p_percent: null, p_amount_paisa: taka(5), p_max_uses: 1 });
    await ok(sell(s.staff, s.shopId, one, cash(taka(30)), { p_promo_code: single.code }));
    await fails(check(s.staff, s.shopId, single.code, one), "PROMO_USED_UP");
    await fails(sell(s.staff, s.shopId, one, cash(taka(30)), { p_promo_code: single.code }), "PROMO_USED_UP");

    const perCustomer = await newCampaign(s.depot, DEPOT, { p_kind: "fixed", p_percent: null, p_amount_paisa: taka(5), p_once_per_customer: true });
    const phone = `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    const customer = await ok<string>(s.staff.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Promo Customer", p_phone: phone }));
    await ok(sell(s.staff, s.shopId, one, cash(taka(30)), { p_customer_id: customer, p_promo_code: perCustomer.code }));
    await fails(check(s.staff, s.shopId, perCustomer.code, one, { p_customer_id: customer }), "PROMO_ALREADY_USED");
    await fails(sell(s.staff, s.shopId, one, cash(taka(30)), { p_customer_id: customer, p_promo_code: perCustomer.code }), "PROMO_ALREADY_USED");
    await ok(sell(s.staff, s.shopId, one, cash(taka(30)), { p_promo_code: perCustomer.code }));
    await ok(sell(s.staff, s.shopId, one, cash(taka(30)), { p_promo_code: perCustomer.code }));
  });

  it("who runs a campaign: the depot for chosen shops, an own-business admin for their shop, nobody else", async () => {
    const depot = DEPOT;
    const jamal = await as("jamal");
    const feniItems = [{ product_id: p35, qty: 1 }];

    // A depot campaign for this shop only is unknown at Feni.
    const ours = await newCampaign(s.depot, depot);
    await fails(check(jamal, FENI, ours.code, feniItems), "PROMO_NOT_FOUND");
    // A shop's own campaign works there and nowhere else.
    const shopOwn = await newCampaign(s.admin, s.shopId, { p_shop_ids: [] });
    await ok(check(s.staff, s.shopId, shopOwn.code, [{ product_id: p150, qty: 1 }]));
    await fails(check(jamal, FENI, shopOwn.code, feniItems), "PROMO_NOT_FOUND");

    await fails(campaign(await as("feniAdmin"), FENI), "NOT_PERMITTED"); // partnership: only through the depot
    await fails(campaign(s.staff, s.shopId), "NOT_PERMITTED");
    await fails(campaign(s.admin, depot), "NOT_PERMITTED");
    await fails(campaign(s.admin, depot, { p_id: ours.id }), "NOT_PERMITTED");
    await fails(s.admin.rpc("set_promo_active", { p_id: ours.id, p_active: false }), "NOT_PERMITTED");
    await fails(s.staff.rpc("set_promo_active", { p_id: shopOwn.id, p_active: false }), "NOT_PERMITTED");

    await fails(campaign(s.depot, depot, { p_code: ours.code.toLowerCase() }), "PROMO_CODE_TAKEN");
    await fails(campaign(s.depot, depot, { p_code: "A!" }), "PROMO_CODE_INVALID");
    await fails(campaign(s.depot, depot, { p_shop_ids: [] }), "PROMO_NO_SHOPS");
    await fails(campaign(s.depot, depot, { p_percent: 101 }), "INVALID_AMOUNT");
    await fails(campaign(s.depot, depot, { p_starts_on: today(), p_ends_on: addDaysToDate(today(), -1) }), "INVALID_DATE");

    const { data: audit } = await service().from("audit_log").select("action").eq("entity", "promo_campaign").eq("entity_id", shopOwn.id);
    expect(audit?.map((a) => a.action)).toEqual(["create"]);
  });

  it("only admins read campaigns, and only the ones that cover their shop", async () => {
    const depot = DEPOT;
    const theirs = await newCampaign(s.admin, s.shopId, { p_shop_ids: [] });
    const forThem = await newCampaign(s.depot, depot);
    const { data: staffRows } = await s.staff.from("promo_campaigns").select("id").in("id", [theirs.id, forThem.id]);
    expect(staffRows ?? []).toEqual([]);
    const { data: adminRows } = await s.admin.from("promo_campaigns").select("id").in("id", [theirs.id, forThem.id]);
    expect((adminRows ?? []).map((r) => r.id).sort()).toEqual([theirs.id, forThem.id].sort());
    const { data: feniRows } = await (await as("feniAdmin")).from("promo_campaigns").select("id").in("id", [theirs.id, forThem.id]);
    expect(feniRows ?? []).toEqual([]);
  });

  it("a return gives back what the line cost after the discount: 1 then 2 of 3 × ৳150 at ৳20 off → ৳143.33 + ৳286.67", async () => {
    const c = await newCampaign(s.depot, DEPOT, { p_max_discount_paisa: taka(20) });
    const sale = await ok<Sale>(sell(s.staff, s.shopId, [{ product_id: p150, qty: 3 }], cash(taka(430)), { p_promo_code: c.code }));
    const { data: item } = await service().from("sale_items").select("id").eq("sale_id", sale.id).single();
    const first = await ok<{ id: string; refund_total_paisa: number }>(s.staff.rpc("request_customer_return", {
      p_sale_id: sale.id, p_items: [{ sale_item_id: item!.id, qty: 1 }], p_refund_method: "cash" }));
    expect(first.refund_total_paisa).toBe(14333);
    const rest = await ok<{ id: string; refund_total_paisa: number }>(s.staff.rpc("request_customer_return", {
      p_sale_id: sale.id, p_items: [{ sale_item_id: item!.id, qty: 2 }], p_refund_method: "cash" }));
    expect(rest.refund_total_paisa).toBe(28667);
    await ok(s.admin.rpc("decide_customer_return", { p_return_id: first.id, p_approve: true }));
    await ok(s.admin.rpc("decide_customer_return", { p_return_id: rest.id, p_approve: true }));
    const { data: items } = await service().from("customer_return_items").select("refund_paisa").in("return_id", [first.id, rest.id]);
    expect((items ?? []).reduce((a, r) => a + Number(r.refund_paisa), 0)).toBe(taka(430));
  });

  it("the owner side sees what its campaign gave away; a shop admin sees only their own shop's part", async () => {
    type Usage = { campaign_id: string; uses: number; discount_paisa: number };
    const c = await newCampaign(s.depot, DEPOT, { p_kind: "fixed", p_percent: null, p_amount_paisa: taka(7) });
    await ok(sell(s.staff, s.shopId, [{ product_id: p35, qty: 1 }], cash(taka(28)), { p_promo_code: c.code }));
    const usage = async (client: SupabaseClient) =>
      (await ok<Usage[]>(client.rpc("promo_usage"))).find((u) => u.campaign_id === c.id);
    // The depot does not see this own-business shop's sales, but it does see its own campaign's cost.
    expect(await usage(s.depot)).toMatchObject({ uses: 1, discount_paisa: taka(7) });
    expect(await usage(s.admin)).toMatchObject({ uses: 1, discount_paisa: taka(7) });
    expect(await usage(await as("feniAdmin"))).toBeUndefined();
  });

  it("the P&L shows sales before discounts, the promo discounts, and the same net sales", async () => {
    type Pnl = { sales_paisa: number; discounts_paisa: number; returns_paisa: number; net_sales_paisa: number };
    const pnl = () => ok<Pnl>(s.admin.rpc("shop_pnl", { p_shop_id: s.shopId, p_from: today(), p_to: today() }));
    const before = await pnl();
    const c = await newCampaign(s.depot, DEPOT, { p_max_discount_paisa: taka(20) });
    await ok(sell(s.staff, s.shopId, [{ product_id: p150, qty: 2 }], cash(taka(280)), { p_promo_code: c.code }));
    const after = await pnl();
    expect(Number(after.sales_paisa) - Number(before.sales_paisa)).toBe(taka(300));
    expect(Number(after.discounts_paisa) - Number(before.discounts_paisa)).toBe(taka(20));
    expect(Number(after.net_sales_paisa) - Number(before.net_sales_paisa)).toBe(taka(280));
    expect(Number(after.net_sales_paisa)).toBe(Number(after.sales_paisa) - Number(after.discounts_paisa) - Number(after.returns_paisa));
  });
});

