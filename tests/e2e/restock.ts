import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";

const DEPOT = "10000000-0000-4000-b000-000000000000";
const SONAPUR = "10000000-0000-4000-b000-000000000001";
/** The products the specs sell and send back: Bath Soap, Tea Leaves 400g, Candles. */
const NAMES = ["Bath Soap 100g", "Tea Leaves 400g", "Candles (6 pack)"];
const ENOUGH = 40;
const DELIVERY = 100;

async function signIn(email: string): Promise<SupabaseClient> {
  for (let attempt = 0; ; attempt++) {
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await client.auth.signInWithPassword({ email, password: "Admin@1234" });
    if (!error) return client;
    if (attempt >= 3) throw new Error(`restock: sign in ${email}: ${error.message}`);
    await new Promise((r) => setTimeout(r, 5_000));
  }
}

async function ok<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`restock: ${error.message}`);
  return data as T;
}

/**
 * Every run of the suite sells real demo stock, and a shelf that ran empty used
 * to fail the counter tests. Before a run the depot tops up Sonapur the way a
 * depot does: it buys if it is short, sends an invoice, and the shop confirms it.
 */
export default async function restock() {
  config({ path: ".env.local", quiet: true });
  const depot = await signIn("admin@moonstar.test");
  const products = await ok<{ id: string; name: string; purchase_price_paisa: number }[]>(
    depot.from("products").select("id, name, purchase_price_paisa").eq("owner_shop_id", DEPOT).in("name", NAMES));
  const held = await ok<{ shop_id: string; product_id: string; saleable_qty: number }[]>(
    depot.from("stock_balances").select("shop_id, product_id, saleable_qty").in("shop_id", [DEPOT, SONAPUR]).in("product_id", products.map((p) => p.id)));
  const qty = (shop: string, product: string) => Number(held.find((h) => h.shop_id === shop && h.product_id === product)?.saleable_qty ?? 0);

  const short = products.filter((p) => qty(SONAPUR, p.id) < ENOUGH);
  if (!short.length) return;
  const buy = short.filter((p) => qty(DEPOT, p.id) < DELIVERY);
  if (buy.length) {
    await ok(depot.rpc("create_purchase", {
      p_shop_id: DEPOT, p_supplier_name: "Test restock", p_supplier_invoice_no: `E2E-${Date.now()}`,
      p_items: buy.map((p) => ({ product_id: p.id, qty: DELIVERY, unit_cost_paisa: p.purchase_price_paisa })),
    }));
  }
  const invoice = await ok<{ id: string }>(depot.rpc("create_depot_invoice", {
    p_shop_id: SONAPUR, p_items: short.map((p) => ({ product_id: p.id, qty: DELIVERY })),
  }));
  const shop = await signIn("sonapur.admin@moonstar.test");
  await ok(shop.rpc("confirm_invoice_receipt", { p_invoice_id: invoice.id, p_items: [] }));
}
