import { describe, expect, it } from "vitest";
import { newShop, ok, service } from "./helpers";

describe("the approval PIN is saved only by the server", () => {
  it("a signed-in admin's browser can use neither function", async () => {
    const s = await newShop("own_business");
    const before = await service().from("profiles").select("approval_pin_hash").eq("user_id", s.adminId).single();
    const old = await s.admin.rpc("set_approval_pin", { p_pin: "135790" });
    const svc = await s.admin.rpc("svc_set_approval_pin", { p_user_id: s.adminId, p_pin: "135790" });
    expect(old.error?.code).toBe("42501");
    expect(svc.error?.code).toBe("42501");
    const after = await service().from("profiles").select("approval_pin_hash").eq("user_id", s.adminId).single();
    expect(after.data).toEqual(before.data);

    // The server can, and the log names the person.
    await ok(service().rpc("svc_set_approval_pin", { p_user_id: s.adminId, p_pin: "135790" }));
    const { data } = await service().from("audit_log").select("actor").eq("action", "set_approval_pin").eq("entity_id", s.adminId);
    expect(data).toEqual([{ actor: s.adminId }]);
    const staff = await service().rpc("svc_set_approval_pin", { p_user_id: s.staffId, p_pin: "135790" });
    expect(staff.error?.message).toContain("NOT_PERMITTED");
  }, 120_000);
});
