import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import { expect } from "vitest";

const URL = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const PUBLISHABLE = () => process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const DEPOT = "10000000-0000-4000-b000-000000000000";
export const SONAPUR = "10000000-0000-4000-b000-000000000001";
export const FENI = "10000000-0000-4000-b000-000000000002";

export const USERS = {
  depotAdmin: { email: "admin@moonstar.test", password: "Admin@1234", id: "00000000-0000-4000-a000-000000000001" },
  sonapurAdmin: { email: "sonapur.admin@moonstar.test", password: "Admin@1234", id: "00000000-0000-4000-a000-000000000011" },
  rahim: { email: "rahim@sonapur.pos.local", password: "123456", id: "00000000-0000-4000-a000-000000000012" },
  feniAdmin: { email: "feni.admin@moonstar.test", password: "Admin@1234", id: "00000000-0000-4000-a000-000000000021" },
  jamal: { email: "jamal@feni.pos.local", password: "123456", id: "00000000-0000-4000-a000-000000000022" },
} as const;

/** Service role: only for test setup and for reading the truth behind RLS. */
export function service(): SupabaseClient {
  return createClient(URL(), process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}

const anonClient = () => createClient(URL(), PUBLISHABLE(), { auth: { persistSession: false, autoRefreshToken: false } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A real signed-in session, exactly like the app uses. A hosted project allows
 * about 30 sign-ins per 5 minutes from one address; when that is reached this
 * waits for the window to pass rather than failing the test. A dropped
 * connection ("fetch failed") is retried a few times too: it is the network,
 * not the code under test.
 */
export async function signIn(email: string, password: string): Promise<SupabaseClient> {
  for (let attempt = 0; ; attempt++) {
    const client = anonClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (!error) return client;
    const limited = /rate limit/i.test(error.message);
    const dropped = /fetch failed/i.test(error.message) && attempt < 3;
    if ((!limited && !dropped) || attempt >= 12) throw new Error(`sign in ${email}: ${error.message}`);
    await sleep(limited ? 30_000 : 5_000);
  }
}

// The seeded users' sessions are reused across files and runs (they are never
// revoked by a test), so a full run signs each of them in about once an hour.
const SESSIONS = path.join("node_modules", ".cache", "moonstar-db-sessions.json");
type Saved = Record<string, { access_token: string; refresh_token: string; expires_at: number }>;
const readSaved = (): Saved => { try { return JSON.parse(fs.readFileSync(SESSIONS, "utf8")) as Saved; } catch { return {}; } };
const seeded = new Map<string, Promise<SupabaseClient>>();

async function seededClient(user: keyof typeof USERS): Promise<SupabaseClient> {
  const saved = readSaved()[user];
  if (saved && saved.expires_at * 1000 > Date.now() + 10 * 60_000) {
    const client = anonClient();
    const { error } = await client.auth.setSession(saved);
    if (!error) return client;
  }
  const client = await signIn(USERS[user].email, USERS[user].password);
  const { data } = await client.auth.getSession();
  if (data.session) {
    const { access_token, refresh_token, expires_at = 0 } = data.session;
    fs.mkdirSync(path.dirname(SESSIONS), { recursive: true });
    fs.writeFileSync(SESSIONS, JSON.stringify({ ...readSaved(), [user]: { access_token, refresh_token, expires_at } }));
  }
  return client;
}

export function as(user: keyof typeof USERS) {
  let client = seeded.get(user);
  if (!client) {
    client = seededClient(user);
    client.catch(() => seeded.delete(user));
    seeded.set(user, client);
  }
  return client;
}

/** Drops every cached seeded session: the demo tools delete and recreate those logins. */
export function forgetSessions() {
  seeded.clear();
  fs.rmSync(SESSIONS, { force: true });
}

let counter = 0;
export function uniq(prefix = "T") {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}${Math.floor(Math.random() * 1e4)}`.toLowerCase();
}

export const taka = (n: number) => Math.round(n * 100);

export async function ok<T = unknown>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

export async function fails(p: PromiseLike<{ error: { message: string } | null }>, code: string) {
  const { error } = await p;
  expect(error, `expected ${code}`).not.toBeNull();
  expect(error!.message.startsWith(code), `expected ${code}, got ${error!.message}`).toBe(true);
  return error!.message;
}

export async function qty(shopId: string, productId: string, bucket: "saleable" | "returned" | "damaged" = "saleable") {
  const { data } = await service().from("stock_balances").select(`${bucket}_qty`).eq("shop_id", shopId).eq("product_id", productId).maybeSingle();
  return Number((data as Record<string, number> | null)?.[`${bucket}_qty`] ?? 0);
}

export async function shopDue(shopId: string) {
  const { data } = await service().from("shop_ledger_entries").select("amount_paisa").eq("shop_id", shopId);
  return (data ?? []).reduce((a: number, r: { amount_paisa: number }) => a + Number(r.amount_paisa), 0);
}

/** A depot product with `stock` pieces bought at `cost` taka. */
export async function depotProduct(depot: SupabaseClient, opts: { cost?: number; wholesale?: number; retail?: number; stock?: number; reorder?: number | null } = {}) {
  const { cost = 100, wholesale = 120, retail = 150, stock = 0, reorder = null } = opts;
  const id = await ok<string>(depot.rpc("upsert_product", {
    p_id: null, p_owner_shop_id: DEPOT, p_name: uniq("Product "), p_barcode: uniq("BC"), p_unit: "pcs",
    p_purchase_price_paisa: taka(cost), p_wholesale_price_paisa: taka(wholesale), p_retail_price_paisa: taka(retail),
    p_reorder_level: reorder, p_is_active: true,
  }));
  if (stock > 0) {
    await ok(depot.rpc("create_purchase", { p_shop_id: DEPOT, p_supplier_name: "Co", p_supplier_invoice_no: uniq(), p_items: [{ product_id: id, qty: stock, unit_cost_paisa: taka(cost) }] }));
  }
  return id;
}

/** Sends `n` pieces to a shop and confirms them as that shop's admin. */
export async function stockShop(depot: SupabaseClient, shopAdmin: SupabaseClient, shopId: string, productId: string, n: number) {
  const inv = await ok<{ id: string }>(depot.rpc("create_depot_invoice", { p_shop_id: shopId, p_items: [{ product_id: productId, qty: n }] }));
  await ok(shopAdmin.rpc("confirm_invoice_receipt", { p_invoice_id: inv.id, p_items: [] }));
  return inv.id;
}

/** A brand-new shop with its own admin and one staff member (isolated numbers per test). */
export async function newShop(type: "own_business" | "partnership", opts: { expiresOn?: string; signOff?: boolean } = {}) {
  const depot = await as("depotAdmin");
  const code = uniq("s").replace(/[^a-z0-9]/g, "").slice(0, 18);
  const shopId = await ok<string>(depot.rpc("create_shop", {
    p_type: type, p_name: `Shop ${code}`, p_code: code, p_address: null, p_phone: "01700000000",
    p_expires_at: type === "own_business" ? new Date(`${opts.expiresOn ?? "2099-12-31"}T00:00:00+06:00`).toISOString() : null,
  }));
  const admin = await createPerson(shopId, "shop_admin", `${code}.admin@moonstar.test`, "Admin@1234", USERS.depotAdmin.id);
  const staffEmail = `staff@${code}.pos.local`;
  const staff = await createPerson(shopId, "staff", staffEmail, "123456", admin.id);
  const adminClient = await signIn(admin.email, "Admin@1234");
  if (opts.signOff !== false) await signOffOpening(adminClient, shopId);
  return { shopId, code, depot, admin: adminClient, adminId: admin.id, staff: await signIn(staffEmail, "123456"), staffId: staff.id };
}

export type OpeningLine = { item: string; value: number | null };

/** Compares every opening figure with an old record that says the same, then signs. The counter opens after this. */
export async function signOffOpening(admin: SupabaseClient, shopId: string) {
  const { items } = await ok<{ items: OpeningLine[] }>(admin.rpc("opening_status", { p_shop_id: shopId }));
  await Promise.all(items.map((i) => ok(admin.rpc("save_opening_check", {
    p_shop_id: shopId, p_item: i.item, p_old_value: i.value ?? 0, p_counted: i.item === "cash" ? 0 : null, p_reason: null,
  }))));
  await ok(admin.rpc("sign_off_opening", { p_shop_id: shopId }));
}

export async function createPerson(shopId: string, role: "shop_admin" | "staff", email: string, password: string, actor: string) {
  const svc = service();
  const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(error?.message ?? "createUser");
  await ok(svc.rpc("svc_create_profile", {
    p_user_id: data.user.id, p_shop_id: shopId, p_role: role, p_username: email.split("@")[0]!.replace(/[^a-z0-9._-]/g, ""),
    p_display_name: email.split("@")[0], p_actor: actor,
  }));
  return { id: data.user.id, email };
}

export async function sell(client: SupabaseClient, shopId: string, items: { product_id: string; qty: number; is_incentive?: boolean }[], payments: unknown[], extra: Record<string, unknown> = {}) {
  return client.rpc("create_sale", {
    p_shop_id: shopId, p_customer_id: null, p_price_type: "retail", p_approval_id: null,
    p_items: items, p_payments: payments, p_client_ref: null, p_note: null, ...extra,
  });
}
