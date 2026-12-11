"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { staffEmail } from "@/lib/staff-email";

export type LoginState = { error?: "failed" | "locked" | "inactive" } | undefined;

const SESSION_COOKIE = "pos_session";

const staffSchema = z.object({
  shopCode: z.string().trim().regex(/^[a-zA-Z0-9]{2,20}$/),
  username: z.string().trim().regex(/^[a-zA-Z0-9._-]{2,30}$/),
  pin: z.string().regex(/^\d{6}$/),
});

const adminSchema = z.object({
  email: z.email(),
  password: z.string().min(6),
});

async function signIn(login: string, password: string): Promise<LoginState> {
  const admin = supabaseAdmin();
  const { data: locked } = await admin.rpc("svc_login_locked", { p_login: login });
  if (locked) return { error: "locked" };

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email: login, password });
  await admin.rpc("svc_record_login", { p_login: login, p_succeeded: !error });
  if (error) return { error: "failed" };

  // A revoked profile can still hold valid auth credentials; refuse it here.
  const { error: ctxError } = await supabase.rpc("get_my_context");
  if (ctxError) {
    await supabase.auth.signOut();
    return { error: "inactive" };
  }
  const { data: sessionId } = await supabase.rpc("start_session");
  const store = await cookies();
  if (typeof sessionId === "string") {
    store.set(SESSION_COOKIE, sessionId, { httpOnly: true, sameSite: "lax", path: "/" });
  }
  return undefined;
}

export async function loginStaff(_: LoginState, form: FormData): Promise<LoginState> {
  const parsed = staffSchema.safeParse({
    shopCode: form.get("shopCode"),
    username: form.get("username"),
    pin: form.get("pin"),
  });
  if (!parsed.success) return { error: "failed" };
  const result = await signIn(staffEmail(parsed.data.shopCode, parsed.data.username), parsed.data.pin);
  if (result?.error) return result;
  redirect("/");
}

export async function loginAdmin(_: LoginState, form: FormData): Promise<LoginState> {
  const parsed = adminSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "failed" };
  const result = await signIn(parsed.data.email.toLowerCase(), parsed.data.password);
  if (result?.error) return result;
  redirect("/");
}

export async function logout(reason?: string) {
  const supabase = await supabaseServer();
  const store = await cookies();
  const sessionId = store.get(SESSION_COOKIE)?.value;
  if (sessionId) await supabase.rpc("end_session", { p_session_id: sessionId });
  // This device only. The default scope is global: a device signed out
  // because the same user signed in elsewhere would end that new sign-in too.
  await supabase.auth.signOut({ scope: "local" });
  store.delete(SESSION_COOKIE);
  redirect(reason ? `/login?reason=${encodeURIComponent(reason)}` : "/login");
}

export async function getSessionId() {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

/** Idle-lock unlock: re-checks the PIN (staff) or password (admins). */
export async function verifyUnlock(secret: string): Promise<boolean> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;
  if (!email || !secret) return false;
  const admin = supabaseAdmin();
  const { data: locked } = await admin.rpc("svc_login_locked", { p_login: email });
  if (locked) return false;
  const { error } = await supabase.auth.signInWithPassword({ email, password: secret });
  await admin.rpc("svc_record_login", { p_login: email, p_succeeded: !error });
  return !error;
}

export async function setLocale(locale: "en" | "bn") {
  const store = await cookies();
  store.set("locale", locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
