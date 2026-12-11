import { afterAll, describe, expect, it } from "vitest";
import { as, fails, forgetSessions, ok, service, USERS } from "./helpers";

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
    // Leave the stack as every other test expects it: demo on, demo loaded.
    await service().auth.admin.updateUserById(USERS.depotAdmin.id, { password: USERS.depotAdmin.password });
    await ok(service().rpc("svc_set_demo_mode", { p_on: true }));
    const status = await ok<Status>((await as("depotAdmin")).rpc("demo_status"));
    if (status.shops === 0) await ok((await as("depotAdmin")).rpc("demo_load"));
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

  it("after go live, demo tools refuse", async () => {
    await service().auth.admin.updateUserById(USERS.depotAdmin.id, { password: "A-real-password-9" });
    // The depot admin's session survives go-live; only the shops' logins go.
    const live = await ok<Status>((await as("depotAdmin")).rpc("go_live"));
    expect(live).toMatchObject({ demo_mode: false, shops: 0, products: 0 });
    await fails((await as("depotAdmin")).rpc("demo_reset"), "DEMO_MODE_OFF");
    await fails((await as("depotAdmin")).rpc("demo_load"), "DEMO_MODE_OFF");
  });

  it("demo mode cannot be switched back on from the rules screen", async () => {
    await fails((await as("depotAdmin")).rpc("set_business_rule", { p_key: "demo_mode", p_shop_id: null, p_value: true }), "NOT_PERMITTED");
  });
});
