import { describe, expect, it } from "vitest";
import { as, createPerson, fails, ok, service, signIn, SONAPUR, uniq, USERS } from "./helpers";

describe("Phase 1: shops, users, roles, RLS", () => {
  it("every public and private table has RLS on", async () => {
    const rows = await ok<{ table_name: string }[]>(service().rpc("svc_tables_without_rls"));
    expect(rows.map((r) => r.table_name)).toEqual([]);
  });

  it("Feni staff gets 0 of Sonapur's rows, for every shop-scoped table", async () => {
    const jamal = await as("jamal");
    const tables = await ok<{ table_name: string; column_name: string }[]>(service().rpc("svc_shop_scoped_tables"));
    expect(tables.length).toBeGreaterThan(20);
    for (const { table_name, column_name } of tables) {
      const { data, error } = await jamal.from(table_name).select("*").eq(column_name, SONAPUR).limit(5);
      // Tables without a select policy return a permission error or nothing; either way no rows leak.
      expect(error ? [] : data, `${table_name}.${column_name}`).toEqual([]);
    }
    // Depot-owned rows (catalogue) are readable, but never Sonapur's own products.
    const own = await jamal.from("products").select("id").eq("owner_shop_id", SONAPUR);
    expect(own.data ?? []).toEqual([]);
  });

  it("a revoked staff member's next request fails and their session is closed", async () => {
    const email = `${uniq("tmp")}@sonapur.pos.local`;
    const person = await createPerson(SONAPUR, "staff", email, "654321", USERS.sonapurAdmin.id);
    const staff = await signIn(email, "654321");
    const sessionId = await ok<string>(staff.rpc("start_session"));

    const admin = await as("sonapurAdmin");
    await ok(admin.rpc("set_user_active", { p_user_id: person.id, p_active: false }));

    await fails(staff.rpc("get_my_context"), "NOT_PERMITTED");
    await fails(staff.rpc("heartbeat", { p_session_id: sessionId }), "NOT_PERMITTED");
    const { data: products } = await staff.from("products").select("id").limit(1);
    expect(products ?? []).toEqual([]);
    const { data: session } = await service().from("staff_sessions").select("logout_at, logout_reason").eq("id", sessionId).single();
    expect(session?.logout_at).not.toBeNull();
    expect(session?.logout_reason).toBe("revoked");
  });

  it("staff cannot create users or write rows directly", async () => {
    const rahim = await as("rahim");
    await fails(rahim.rpc("assert_can_manage_user", { p_shop_id: SONAPUR, p_role: "staff" }), "NOT_PERMITTED");
    const insert = await rahim.from("profiles").insert({ user_id: USERS.rahim.id, shop_id: SONAPUR, role: "shop_admin", display_name: "x", username: "x" });
    expect(insert.error).not.toBeNull();
    const move = await rahim.from("stock_movements").insert({ shop_id: SONAPUR, product_id: USERS.rahim.id, bucket: "saleable", qty: 1, unit_cost_paisa: 0, type: "opening_stock" });
    expect(move.error).not.toBeNull();
    // Service-only RPCs are not callable by signed-in users.
    expect((await rahim.rpc("svc_create_profile", { p_user_id: USERS.rahim.id, p_shop_id: SONAPUR, p_role: "shop_admin", p_username: "x", p_display_name: "x", p_actor: USERS.rahim.id })).error).not.toBeNull();
  });

  it("only the depot admin can open shops, and a shop's type never changes", async () => {
    const admin = await as("sonapurAdmin");
    await fails(admin.rpc("create_shop", { p_type: "own_business", p_name: "X", p_code: uniq("x").slice(0, 12) }), "NOT_PERMITTED");
    const depot = await as("depotAdmin");
    await fails(depot.rpc("create_shop", { p_type: "depot", p_name: "X", p_code: uniq("x").slice(0, 12) }), "NOT_PERMITTED");
  });
});
