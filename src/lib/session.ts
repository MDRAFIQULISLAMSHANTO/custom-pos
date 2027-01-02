import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import { meansSignedOut } from "./errors";
import type { AppContext, Role, ShopType } from "./types";

type RawContext = {
  user_id: string;
  role: Role;
  display_name: string;
  username: string;
  has_approval_pin: boolean;
  shop: {
    id: string; type: ShopType; name: string; code: string; expires_at: string | null;
    is_active: boolean; status: AppContext["shop"]["status"]; grace_days: number | null;
  };
  depot: AppContext["depot"];
  idle_lock_minutes: number | null;
};

/**
 * The signed-in user's profile and shop; redirects to /login when there is none.
 * A shop's connection drops now and then. Telling a cashier "you have been
 * signed out" over a dropped request sent them to type their PIN again for
 * nothing, so only a real refusal redirects; a failure that outlasts a few
 * retries is thrown, and the error page offers to try again.
 */
export const getContext = cache(async (): Promise<AppContext> => {
  const supabase = await supabaseServer();
  let result = await supabase.rpc("get_my_context");
  for (let attempt = 1; attempt < 3 && result.error && !meansSignedOut(result.error); attempt++) {
    await new Promise((r) => setTimeout(r, 400 * attempt));
    result = await supabase.rpc("get_my_context");
  }
  const { data, error } = result;
  if (error && !meansSignedOut(error)) {
    throw new Error(`CONTEXT_UNAVAILABLE: ${error.code ?? ""} ${error.message}`);
  }
  if (error || !data) {
    redirect("/login?reason=signed_out");
  }
  const raw = data as RawContext;
  const DAY = 24 * 60 * 60 * 1000;
  const expiresMs = raw.shop.expires_at ? new Date(raw.shop.expires_at).getTime() : null;
  const now = Date.now();
  return {
    userId: raw.user_id,
    role: raw.role,
    displayName: raw.display_name,
    username: raw.username,
    hasApprovalPin: raw.has_approval_pin,
    shop: {
      id: raw.shop.id,
      type: raw.shop.type,
      name: raw.shop.name,
      code: raw.shop.code,
      expiresAt: raw.shop.expires_at,
      isActive: raw.shop.is_active,
      status: raw.shop.status,
      graceDays: raw.shop.grace_days ?? 0,
    },
    depot: raw.depot,
    idleLockMinutes: raw.idle_lock_minutes ?? 10,
    expiresInDays: expiresMs === null ? null : Math.ceil((expiresMs - now) / DAY),
    graceDaysLeft: expiresMs === null ? 0 : Math.max(0, Math.ceil((expiresMs + (raw.shop.grace_days ?? 0) * DAY - now) / DAY)),
  };
});

/**
 * A shop can be shut out for two different reasons, and the difference matters
 * to the person reading the screen: its subscription ran out, or the depot
 * paused it. Both close the app; only the words differ.
 */
export function isShutOut(status: AppContext["shop"]["status"]) {
  return status === "locked" || status === "paused";
}

/** For pages: the context, after checking role (and that the shop is open). */
export async function requireRole(...roles: Role[]): Promise<AppContext> {
  const ctx = await getContext();
  if (ctx.role !== "depot_admin" && isShutOut(ctx.shop.status)) redirect("/locked");
  if (roles.length && !roles.includes(ctx.role)) redirect("/not-allowed");
  return ctx;
}

export function isAdmin(ctx: AppContext) {
  return ctx.role === "depot_admin" || ctx.role === "shop_admin";
}

export function homePath(ctx: AppContext) {
  return ctx.role === "staff" ? "/sell" : "/dashboard";
}
