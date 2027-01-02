import { afterAll, describe, expect, it } from "vitest";
import { as, fails, forgetSessions, ok, service, signIn, USERS } from "./helpers";

// Demo data lives in Settings: the depot admin can load, remove or reset the
// whole demo world while demo_mode is on, and "go live" turns it off for good.
// These run last on purpose; every other file builds its own fixtures and the
// seed users come back with the same ids after a reset.

type Status = { demo_mode: boolean; shops: number; products: number; sales: number };

const count = async (table: string) => {
  const { count: n, error } = await service().from(table).select("*", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return n ?? 0;
};

describe("demo data", () => {
  afterAll(async () => {
    // Leave the stack as every other test expects it: demo on, demo loaded,
    // the depot admin back on the seeded password and PIN.
    await service().auth.admin.updateUserById(USERS.depotAdmin.id, { password: USERS.depotAdmin.password });
    forgetSessions();
    await ok(service().rpc("svc_set_demo_mode", { p_on: true }));
    const status = await ok<Status>((await as("depotAdmin")).rpc("demo_status"));
    if (status.shops === 0) await ok((await as("depotAdmin")).rpc("demo_load"));
    await ok(service().rpc("svc_set_approval_pin", { p_user_id: USERS.depotAdmin.id, p_pin: "111111" }));
    forgetSessions();
  });

  it("only the depot admin may touch it", async () => {
    await fails((await as("sonapurAdmin")).rpc("demo_reset"), "NOT_PERMITTED");
    await fails((await as("rahim")).rpc("demo_remove"), "NOT_PERMITTED");
    await fails((await as("sonapurAdmin")).rpc("demo_status"), "NOT_PERMITTED");
  });

  it("reset builds a month of trading", async () => {
    const status = await ok<Status>((await as("depotAdmin")).rpc("demo_reset"));
    forgetSessions();
    expect(status.demo_mode).toBe(true);
    expect(status.shops).toBe(8);
    expect(await count("products")).toBeGreaterThanOrEqual(60);
    expect(await count("customers")).toBeGreaterThanOrEqual(25);

    const since = new Date(Date.now() - 30 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
    const { data, error } = await service().from("sales").select("business_date").gte("business_date", since);
    if (error) throw new Error(error.message);
    expect(new Set(data.map((r) => r.business_date)).size).toBeGreaterThanOrEqual(25);
    // The lines go back with their bills, or every line-based report says "today".
    const { data: lines, error: linesError } = await service().from("sale_items").select("business_date").gte("business_date", since);
    if (linesError) throw new Error(linesError.message);
    expect(new Set(lines.map((r) => r.business_date)).size).toBeGreaterThanOrEqual(25);

    // The seed logins still work after the world is rebuilt.
    const rahim = await as("rahim");
    expect((await rahim.auth.getUser()).data.user).not.toBeNull();
  });

  it("remove leaves only the depot and its admins, and load brings it back", async () => {
    const gone = await ok<Status>((await as("depotAdmin")).rpc("demo_remove"));
    forgetSessions();
    expect(gone).toMatchObject({ shops: 0, products: 0, sales: 0 });
    expect(await count("shops")).toBe(1);
    const { data: roles } = await service().from("profiles").select("role");
    expect(new Set((roles ?? []).map((r) => r.role))).toEqual(new Set(["depot_admin"]));

    const back = await ok<Status>((await as("depotAdmin")).rpc("demo_load"));
    expect(back.shops).toBe(8);
    await fails((await as("depotAdmin")).rpc("demo_load"), "DEMO_NOT_EMPTY");
  });

  it("go live refuses while a depot admin still has the demo password", async () => {
    await fails((await as("depotAdmin")).rpc("go_live"), "DEMO_PASSWORD_IN_USE");
  });

  it("go live ends every depot admin session, and demo tools refuse after it", async () => {
    const password = "A-real-password-9";
    await service().auth.admin.updateUserById(USERS.depotAdmin.id, { password });
    // A second session, as if someone had signed in with the published password earlier.
    const elsewhere = await signIn(USERS.depotAdmin.email, password);
    // Changing the password ends the sessions opened before it, so the caller
    // signs in afresh too rather than reusing a cached one.
    forgetSessions();
    const caller = await signIn(USERS.depotAdmin.email, password);
    const live = await ok<Status>(caller.rpc("go_live"));
    expect(live).toMatchObject({ demo_mode: false, shops: 0, products: 0 });

    // Every depot admin signs in again, the caller included: any of those
    // sessions could have been opened with the published password.
    expect((await elsewhere.auth.refreshSession()).error).not.toBeNull();
    await fails(caller.rpc("get_my_context"), "NOT_PERMITTED");
    // Its access token stays signed for up to an hour, so every API request
    // checks the session still exists — not just the app's context call.
    await fails(caller.from("shops").select("id"), "NOT_PERMITTED");
    await fails(caller.rpc("depot_overview", { p_from: "2026-01-01", p_to: "2026-01-31" }), "NOT_PERMITTED");
    forgetSessions();

    // The seeded approval PIN (111111) is public too, so it is cleared.
    const { data: pins } = await service().from("profiles").select("approval_pin_hash").eq("role", "depot_admin");
    expect((pins ?? []).every((p) => p.approval_pin_hash === null)).toBe(true);

    const again = await signIn(USERS.depotAdmin.email, password);
    await ok(again.rpc("get_my_context"));
    await fails(again.rpc("demo_reset"), "DEMO_MODE_OFF");
    await fails(again.rpc("demo_load"), "DEMO_MODE_OFF");
    // Nor can the rules screen switch demo mode back on.
    await fails(again.rpc("set_business_rule", { p_key: "demo_mode", p_shop_id: null, p_value: true }), "NOT_PERMITTED");
  });
});
