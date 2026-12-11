import { describe, expect, it } from "vitest";
import { as, depotProduct, fails, newShop, ok, sell, service, stockShop, taka } from "./helpers";

/** Dhaka midnight, `offsetDays` from today, as an ISO instant. */
const dhakaStart = (offsetDays: number) =>
  new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(Date.now() + offsetDays * 86400000))}T00:00:00+06:00`).toISOString();

const dhakaDate = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(d);
};

describe("Phase 9: subscriptions and expiry", () => {
  it("expired yesterday with grace 3 → reads work, create_sale → SHOP_EXPIRED", async () => {
    const s = await newShop("own_business");
    const p = await depotProduct(s.depot, { stock: 2 });
    await stockShop(s.depot, s.admin, s.shopId, p, 2);
    await ok(s.depot.rpc("set_shop_expiry", { p_shop_id: s.shopId, p_expires_on: dhakaDate(-1) }));
    const ctx = await ok<{ shop: { status: string } }>(s.staff.rpc("get_my_context"));
    expect(ctx.shop.status).toBe("grace");
    expect((await s.admin.from("stock_balances").select("saleable_qty").eq("shop_id", s.shopId)).data).toEqual([{ saleable_qty: 2 }]);
    await fails(sell(s.staff, s.shopId, [{ product_id: p, qty: 1 }], [{ method: "cash", amount_paisa: taka(150) }]), "SHOP_EXPIRED");
  });

  it("4 days after expiry → locked: no reads, data untouched", async () => {
    const s = await newShop("own_business");
    const p = await depotProduct(s.depot, { stock: 3 });
    await stockShop(s.depot, s.admin, s.shopId, p, 3);
    const { count: before } = await service().from("stock_movements").select("id", { count: "exact", head: true }).eq("shop_id", s.shopId);
    await ok(s.depot.rpc("set_shop_expiry", { p_shop_id: s.shopId, p_expires_on: dhakaDate(-4) }));
    const ctx = await ok<{ shop: { status: string } }>(s.staff.rpc("get_my_context"));
    expect(ctx.shop.status).toBe("locked");
    expect((await s.admin.from("stock_movements").select("id").eq("shop_id", s.shopId)).data).toEqual([]);
    const { count: after } = await service().from("stock_movements").select("id", { count: "exact", head: true }).eq("shop_id", s.shopId);
    expect(after).toBe(before);
    // Renewing unlocks it again.
    await ok(s.depot.rpc("renew_subscription", { p_shop_id: s.shopId, p_plan: "monthly", p_amount_paisa: taka(500), p_note: null }));
    const again = await ok<{ shop: { status: string } }>(s.staff.rpc("get_my_context"));
    expect(again.shop.status).toBe("active");
  });

  it("yearly renewal on an account that expires 10 Jan 2027 → 10 Jan 2028", async () => {
    const s = await newShop("own_business");
    const depot = await as("depotAdmin");
    await ok(depot.rpc("set_shop_expiry", { p_shop_id: s.shopId, p_expires_on: "2027-01-10" }));
    const r = await ok<{ expires_at: string }>(depot.rpc("renew_subscription", { p_shop_id: s.shopId, p_plan: "yearly", p_amount_paisa: taka(6000), p_note: null }));
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(r.expires_at))).toBe("2028-01-10");
    const { data } = await service().from("subscription_renewals").select("period_from, period_to, amount_paisa").eq("shop_id", s.shopId).single();
    expect(data).toEqual({ period_from: "2027-01-10", period_to: "2028-01-10", amount_paisa: taka(6000) });
  });
  // Pausing is not expiry. The shop is shut either way, but the reason has to
  // survive the trip to the screen, and the paid days must not burn while the
  // shop is shut.
  it("a paused shop reads as paused, not locked, and cannot sell", async () => {
    const s = await newShop("own_business");
    const p = await depotProduct(s.depot, { stock: 2 });
    await stockShop(s.depot, s.admin, s.shopId, p, 2);
    const { count: before } = await service().from("stock_movements").select("id", { count: "exact", head: true }).eq("shop_id", s.shopId);

    await ok(s.depot.rpc("pause_subscription", { p_shop_id: s.shopId, p_reason: "closed for Eid" }));

    const ctx = await ok<{ shop: { status: string } }>(s.staff.rpc("get_my_context"));
    expect(ctx.shop.status).toBe("paused");
    await fails(sell(s.staff, s.shopId, [{ product_id: p, qty: 1 }], [{ method: "cash", amount_paisa: taka(150) }]), "SHOP_PAUSED");
    // Shut out of reads exactly as a locked shop is, and nothing was touched.
    expect((await s.admin.from("stock_movements").select("id").eq("shop_id", s.shopId)).data).toEqual([]);
    const { count: after } = await service().from("stock_movements").select("id", { count: "exact", head: true }).eq("shop_id", s.shopId);
    expect(after).toBe(before);
  });

  it("resuming gives back one day of expiry for every day paused", async () => {
    const s = await newShop("own_business", { expiresOn: "2027-03-10" });
    await ok(s.depot.rpc("pause_subscription", { p_shop_id: s.shopId, p_reason: null }));
    // Backdate the pause by four days: the clock is the only thing a test
    // cannot wait for.
    await service().from("shops").update({ paused_at: dhakaStart(-4) }).eq("id", s.shopId);
    await service().from("subscription_pauses").update({ paused_at: dhakaStart(-4) }).eq("shop_id", s.shopId);

    const r = await ok<{ days_credited: number; expires_at: string }>(s.depot.rpc("resume_subscription", { p_shop_id: s.shopId }));
    expect(r.days_credited).toBe(4);
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(r.expires_at))).toBe("2027-03-14");

    const ctx = await ok<{ shop: { status: string } }>(s.staff.rpc("get_my_context"));
    expect(ctx.shop.status).toBe("active");
    const { data } = await service().from("subscription_pauses").select("days_credited, resumed_at, reason").eq("shop_id", s.shopId).single();
    expect(data?.days_credited).toBe(4);
    expect(data?.resumed_at).not.toBeNull();
  });

  it("a pause lifted the same day credits nothing", async () => {
    const s = await newShop("own_business", { expiresOn: "2027-03-10" });
    await ok(s.depot.rpc("pause_subscription", { p_shop_id: s.shopId, p_reason: null }));
    const r = await ok<{ days_credited: number; expires_at: string }>(s.depot.rpc("resume_subscription", { p_shop_id: s.shopId }));
    expect(r.days_credited).toBe(0);
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(r.expires_at))).toBe("2027-03-10");
  });

  it("pausing twice, resuming twice, and pausing a partnership shop are all refused", async () => {
    const s = await newShop("own_business");
    await ok(s.depot.rpc("pause_subscription", { p_shop_id: s.shopId, p_reason: null }));
    await fails(s.depot.rpc("pause_subscription", { p_shop_id: s.shopId, p_reason: null }), "ALREADY_PAUSED");
    await ok(s.depot.rpc("resume_subscription", { p_shop_id: s.shopId }));
    await fails(s.depot.rpc("resume_subscription", { p_shop_id: s.shopId }), "NOT_PAUSED");

    const partner = await newShop("partnership");
    await fails(s.depot.rpc("pause_subscription", { p_shop_id: partner.shopId, p_reason: null }), "NOT_FOUND");
  });

  it("only the depot can pause a shop", async () => {
    const s = await newShop("own_business");
    await fails(s.admin.rpc("pause_subscription", { p_shop_id: s.shopId, p_reason: null }), "NOT_PERMITTED");
    await fails(s.staff.rpc("pause_subscription", { p_shop_id: s.shopId, p_reason: null }), "NOT_PERMITTED");
  });
});
