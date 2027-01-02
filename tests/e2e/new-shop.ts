import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { ADMIN_PASSWORD, SHOP_ADMIN } from "./helpers";

const DEPOT = "10000000-0000-4000-b000-000000000000";
const PIN = "123456";

const client = (key: string) =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function ok<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`new shop: ${error.message}`);
  return data as T;
}

async function signedIn(email: string, password: string): Promise<SupabaseClient> {
  const c = client(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  await ok(c.auth.signInWithPassword({ email, password }));
  return c;
}

/**
 * A shop nobody has opened yet, with an admin, one seller and a first delivery
 * that came one piece short: `sent` pieces of its own product, one missing.
 * A new shop each time, because signing off happens once and cannot be undone.
 */
export async function newShop(sent: number) {
  config({ path: ".env.local", quiet: true });
  const svc = client(process.env.SUPABASE_SECRET_KEY!);
  const depot = await signedIn(SHOP_ADMIN.depot, ADMIN_PASSWORD);
  const code = `e2e${Date.now().toString(36)}`;
  const name = `New shop ${code}`;
  const product = `Test item ${code}`;
  const id = await ok<string>(depot.rpc("create_shop", {
    p_type: "own_business", p_name: name, p_code: code, p_address: null, p_phone: "01700000000", p_expires_at: "2099-12-31T00:00:00+06:00",
  }));
  const person = async (role: "shop_admin" | "staff", username: string, email: string, password: string) => {
    const { user } = await ok<{ user: { id: string } }>(svc.auth.admin.createUser({ email, password, email_confirm: true }));
    await ok(svc.rpc("svc_create_profile", { p_user_id: user.id, p_shop_id: id, p_role: role, p_username: username, p_display_name: username, p_actor: "00000000-0000-4000-a000-000000000001" }));
  };
  const adminEmail = `${code}.admin@moonstar.test`;
  await person("shop_admin", `${code}.admin`, adminEmail, ADMIN_PASSWORD);
  await person("staff", "seller", `seller@${code}.pos.local`, PIN);

  const barcode = `${Date.now()}`;
  const productId = await ok<string>(depot.rpc("upsert_product", {
    p_id: null, p_owner_shop_id: DEPOT, p_name: product, p_barcode: barcode, p_unit: "pcs",
    p_purchase_price_paisa: 5_000, p_wholesale_price_paisa: 8_000, p_retail_price_paisa: 10_000, p_reorder_level: null, p_is_active: true,
  }));
  await ok(depot.rpc("create_purchase", {
    p_shop_id: DEPOT, p_supplier_name: "Test restock", p_supplier_invoice_no: code, p_items: [{ product_id: productId, qty: sent, unit_cost_paisa: 5_000 }],
  }));
  const invoice = await ok<{ id: string }>(depot.rpc("create_depot_invoice", { p_shop_id: id, p_items: [{ product_id: productId, qty: sent }] }));
  const admin = await signedIn(adminEmail, ADMIN_PASSWORD);
  const [line] = await ok<{ id: string }[]>(depot.from("depot_invoice_items").select("id").eq("invoice_id", invoice.id));
  await ok(admin.rpc("confirm_invoice_receipt", { p_invoice_id: invoice.id, p_items: [{ item_id: line!.id, received_qty: sent - 1 }] }));
  return {
    id, name, code, product, barcode, adminEmail, invoiceId: invoice.id, seller: { username: "seller", pin: PIN },
    /** Says every opening figure matches, so the counter opens. */
    signOff: async () => {
      const { items } = await ok<{ items: { item: string; value: number | null }[] }>(admin.rpc("opening_status", { p_shop_id: id }));
      for (const i of items) {
        await ok(admin.rpc("save_opening_check", { p_shop_id: id, p_item: i.item, p_old_value: i.value ?? 0, p_counted: i.item === "cash" ? 0 : null, p_reason: null }));
      }
      await ok(admin.rpc("sign_off_opening", { p_shop_id: id }));
    },
    drawerExpenses: () => ok(depot.rpc("set_business_rule", { p_key: "expenses_from_drawer", p_shop_id: id, p_value: true })),
    requireShifts: () => ok(depot.rpc("set_business_rule", { p_key: "cash_shift_required", p_shop_id: id, p_value: true })),
  };
}
