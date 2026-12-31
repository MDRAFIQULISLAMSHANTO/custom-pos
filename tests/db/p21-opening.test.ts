import { describe, expect, it } from "vitest";
import { depotProduct, fails, newShop, ok, sell, signOffOpening, stockShop, taka } from "./helpers";

type Status = { signed_at: string | null; items: { item: string; value: number | null; reason: string | null }[] };

describe("Opening sign-off", () => {
  it("a new shop sells only after every line is checked and signed", async () => {
    const s = await newShop("own_business", { signOff: false });
    const p = await depotProduct(s.depot, { stock: 5, wholesale: 300, retail: 400 });
    await stockShop(s.depot, s.admin, s.shopId, p, 5);
    const one = () => sell(s.staff, s.shopId, [{ product_id: p, qty: 1 }], [{ method: "cash", amount_paisa: taka(400) }]);
    await fails(one(), "OPENING_REQUIRED");
    await fails(s.admin.rpc("sign_off_opening", { p_shop_id: s.shopId }), "OPENING_NOT_READY");
    await fails(s.staff.rpc("sign_off_opening", { p_shop_id: s.shopId }), "NOT_PERMITTED");
    await signOffOpening(s.admin, s.shopId);
    await ok(one());
  });

  it("a difference needs a reason, and a figure that moves must be checked again", async () => {
    const s = await newShop("own_business", { signOff: false });
    const check = (p_item: string, p_old_value: number, p_reason: string | null = null) =>
      s.admin.rpc("save_opening_check", { p_shop_id: s.shopId, p_item, p_old_value, p_counted: p_item === "cash" ? 0 : null, p_reason });
    await fails(check("stock", 3), "REASON_REQUIRED");
    await ok(check("stock", 3, "Three were broken"));
    for (const item of ["products", "customer_due", "supplier_due", "depot_due", "cash"]) await ok(check(item, 0));
    await ok(s.depot.rpc("record_opening_balance", { p_shop_id: s.shopId, p_amount_paisa: taka(700), p_as_of: "2026-01-01" }));
    await fails(s.admin.rpc("sign_off_opening", { p_shop_id: s.shopId }), "OPENING_NOT_READY");
    await ok(check("depot_due", taka(700)));
    await ok(s.admin.rpc("sign_off_opening", { p_shop_id: s.shopId }));
    const status = await ok<Status>(s.admin.rpc("opening_status", { p_shop_id: s.shopId }));
    expect(status.items.find((i) => i.item === "stock")).toMatchObject({ value: 0, reason: "Three were broken" });
    await fails(s.depot.rpc("record_opening_balance", { p_shop_id: s.shopId, p_amount_paisa: 1, p_as_of: "2026-01-01" }), "OPENING_LOCKED");
  });

  it("an old due can be corrected before sign-off and not after", async () => {
    const s = await newShop("own_business", { signOff: false });
    const c = await ok<string>(s.admin.rpc("upsert_customer", { p_id: null, p_shop_id: s.shopId, p_name: "Old", p_phone: "01900000002" }));
    const due = (p_amount_paisa: number) => s.admin.rpc("record_customer_opening_due", { p_customer_id: c, p_amount_paisa });
    await ok(due(taka(5000)));
    expect(await ok(due(taka(500)))).toEqual({ due_paisa: taka(500) });
    await fails(s.staff.rpc("record_customer_opening_due", { p_customer_id: c, p_amount_paisa: 1 }), "NOT_PERMITTED");
    await signOffOpening(s.admin, s.shopId);
    await fails(due(taka(5000)), "OPENING_LOCKED");
  });
});
