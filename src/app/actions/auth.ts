"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { staffEmail } from "@/lib/staff-email";
import { parseError } from "@/lib/errors";
import { LOCK_COOKIE, SESSION_COOKIE } from "@/lib/lock-cookie";

export type LoginState = { error?: "failed" | "locked" | "inactive" | "busy" } | undefined;

/** No answer about the password: too many sign-ins at once, or the auth server was not reached. */
const unanswered = (error: { status?: number }) => !error.status || error.status === 429 || error.status >= 500;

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
  // Not a wrong try, so it does not count towards the lockout.
  if (error && unanswered(error)) return { error: "busy" };
  await admin.rpc("svc_record_login", { p_login: login, p_succeeded: !error });
  if (error) return { error: "failed" };

  // A revoked profile can still hold valid auth credentials; refuse it here.
  const { error: ctxError } = await supabase.rpc("get_my_context");
  if (ctxError) {
    await supabase.auth.signOut({ scope: "local" });
    // Only a refusal means the account is off. A dropped connection says so instead.
    return { error: parseError(ctxError).code === "NOT_PERMITTED" ? "inactive" : "busy" };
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
  await rememberTab("staff");
  redirect("/");
}

export async function loginAdmin(_: LoginState, form: FormData): Promise<LoginState> {
  const parsed = adminSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "failed" };
  const result = await signIn(parsed.data.email.toLowerCase(), parsed.data.password);
  if (result?.error) return result;
  await rememberTab("admin");
  redirect("/");
}

/** A counter's phone opens on the counter form next time, an office computer on the admin one. */
async function rememberTab(tab: "admin" | "staff") {
  (await cookies()).set("login_as", tab, { path: "/login", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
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
  store.delete(LOCK_COOKIE);
  redirect(reason ? `/login?reason=${encodeURIComponent(reason)}` : "/login");
}

export async function getSessionId() {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export type SecretResult = { error?: "wrong" | "locked" | "weak" | "failed" | "busy" };

/** Is this the signed-in person's own PIN or password? Wrong tries count like sign-in tries. */
async function checkSecret(supabase: Awaited<ReturnType<typeof supabaseServer>>, secret: string): Promise<SecretResult> {
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;
  if (!email || !secret) return { error: "wrong" };
  const admin = supabaseAdmin();
  const { data: locked } = await admin.rpc("svc_login_locked", { p_login: email });
  if (locked) return { error: "locked" };
  const { error } = await supabase.auth.signInWithPassword({ email, password: secret });
  if (error && unanswered(error)) return { error: "busy" };
  await admin.rpc("svc_record_login", { p_login: email, p_succeeded: !error });
  return error ? { error: "wrong" } : {};
}

/** Idle-lock unlock: re-checks the PIN (staff) or password (admins). */
export async function verifyUnlock(secret: string): Promise<SecretResult> {
  return checkSecret(await supabaseServer(), secret);
}

/** An admin's own password. The current one is asked, so an open computer is not enough to take the account. */
export async function changePassword(current: string, next: string): Promise<SecretResult> {
  if (next.length < 8) return { error: "weak" };
  const supabase = await supabaseServer();
  const check = await checkSecret(supabase, current);
  if (check.error) return check;
  // The current password goes along too, so the auth server can require it as well.
  const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
  if (error) return { error: "weak" };
  // Anyone signed in elsewhere with the old password is signed out. The password is
  // already changed here, so a failure is tried once more and then logged, not shown.
  const first = await supabase.auth.signOut({ scope: "others" });
  if (first.error) {
    const second = await supabase.auth.signOut({ scope: "others" });
    if (second.error) console.error("changePassword: other devices were not signed out", second.error.code);
  }
  return {};
}

export async function changeApprovalPin(current: string, pin: string): Promise<SecretResult> {
  const supabase = await supabaseServer();
  const check = await checkSecret(supabase, current);
  if (check.error) return check;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "failed" };
  // Saved with the service key, so a browser cannot save one without the check above.
  const { error } = await supabaseAdmin().rpc("svc_set_approval_pin", { p_user_id: data.user.id, p_pin: pin });
  return error ? { error: "failed" } : {};
}

export async function setLocale(locale: "en" | "bn") {
  const store = await cookies();
  store.set("locale", locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
