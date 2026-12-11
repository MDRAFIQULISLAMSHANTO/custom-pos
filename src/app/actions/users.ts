"use server";

import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { parseError, type ErrorCode } from "@/lib/errors";
import { staffEmail } from "@/lib/staff-email";
import type { Role } from "@/lib/types";

type Result = { error?: ErrorCode };

const createSchema = z.object({
  shopId: z.uuid(),
  role: z.enum(["depot_admin", "shop_admin", "staff"]),
  displayName: z.string().trim().min(1).max(60),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,30}$/),
  email: z.string().trim().toLowerCase().optional(),
  secret: z.string(),
});

function secretValid(role: Role, secret: string) {
  return role === "staff" ? /^\d{6}$/.test(secret) : secret.length >= 8;
}

/** ST1 / AC1: create a staff or admin account. Permission is checked in the database first. */
export async function createUser(input: z.input<typeof createSchema>): Promise<Result> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success || !secretValid(parsed.data.role, parsed.data.secret)) return { error: "INVALID_PIN" };
  const { shopId, role, displayName, username, secret } = parsed.data;

  const supabase = await supabaseServer();
  const { error: permError } = await supabase.rpc("assert_can_manage_user", { p_shop_id: shopId, p_role: role });
  if (permError) return { error: parseError(permError).code };
  const [{ data: shop }, { data: me }] = await Promise.all([
    supabase.from("shops").select("code").eq("id", shopId).single(),
    supabase.auth.getUser(),
  ]);
  if (!shop || !me.user) return { error: "NOT_FOUND" };

  const email = role === "staff" ? staffEmail(shop.code, username) : parsed.data.email;
  if (!email || !z.email().safeParse(email).success) return { error: "INVALID_EMAIL" };

  const admin = supabaseAdmin();
  const { data: created, error } = await admin.auth.admin.createUser({ email, password: secret, email_confirm: true });
  if (error || !created.user) return { error: /already|exists|registered/i.test(error?.message ?? "") ? "DUPLICATE_USERNAME" : "UNKNOWN" };

  const { error: profileError } = await admin.rpc("svc_create_profile", {
    p_user_id: created.user.id, p_shop_id: shopId, p_role: role, p_username: username, p_display_name: displayName, p_actor: me.user.id,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: parseError(profileError).code };
  }
  return {};
}

/** ST4: revoke (signs out everywhere, blocks sign-in) or reactivate. */
export async function setUserActive(userId: string, active: boolean): Promise<Result> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_user_active", { p_user_id: userId, p_active: active });
  if (error) return { error: parseError(error).code };
  await supabaseAdmin().auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  return {};
}

export async function resetSecret(userId: string, secret: string): Promise<Result> {
  const supabase = await supabaseServer();
  const { data: target } = await supabase.from("profiles").select("shop_id, role").eq("user_id", userId).maybeSingle();
  if (!target) return { error: "NOT_FOUND" };
  if (!secretValid(target.role as Role, secret)) return { error: "INVALID_PIN" };
  const { error: permError } = await supabase.rpc("assert_can_manage_user", { p_shop_id: target.shop_id, p_role: target.role });
  if (permError) return { error: parseError(permError).code };
  const { error } = await supabaseAdmin().auth.admin.updateUserById(userId, { password: secret });
  return error ? { error: "UNKNOWN" } : {};
}
