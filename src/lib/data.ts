import "server-only";
import { supabaseServer } from "./supabase/server";
import type { Category, Company, Product, Shop, StockBalance, Unit } from "./types";

export async function db() {
  return supabaseServer();
}

export async function getShops(): Promise<Shop[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("shops").select("*").order("type").order("name");
  return (data ?? []) as Shop[];
}

/** Products a shop can stock: depot catalogue plus the shop's own (RLS applies). */
export async function getProducts(owners: string[], includeInactive = false): Promise<Product[]> {
  const supabase = await supabaseServer();
  let q = supabase.from("products").select("*").in("owner_shop_id", owners).order("name");
  if (!includeInactive) q = q.eq("is_active", true);
  const { data } = await q;
  return (data ?? []) as Product[];
}

export async function getCompanies(): Promise<Company[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("companies").select("id, name, is_active").order("created_at");
  return (data ?? []) as Company[];
}

export async function getCategories(): Promise<Category[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("categories").select("id, name, is_active").order("created_at");
  return (data ?? []) as Category[];
}

/** The units-of-measure list, A to Z. A product's unit is one of these names. */
export async function getUnits(): Promise<Unit[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("units").select("id, name, is_active").order("name");
  return (data ?? []) as Unit[];
}

export async function getBalances(shopId: string): Promise<Map<string, StockBalance>> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("stock_balances").select("*").eq("shop_id", shopId);
  return new Map(((data ?? []) as StockBalance[]).map((b) => [b.product_id, b]));
}

export async function getProfilesMap(): Promise<Map<string, string>> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("profiles").select("user_id, display_name");
  return new Map((data ?? []).map((p: { user_id: string; display_name: string }) => [p.user_id, p.display_name]));
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`rpc ${fn} failed`, error.message);
    return null;
  }
  return data as T;
}

/** A business rule for a shop (per-shop override, else global). BUILD_PLAN.md §2. */
export async function getRule<T = unknown>(key: string, shopId?: string | null): Promise<T | null> {
  return (await getRuleLookup<T>(key))(shopId ?? null);
}

/** One rule for many shops in one read: each shop's own value, else the global one. */
export async function getRuleLookup<T = unknown>(key: string): Promise<(shopId: string | null) => T | null> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("business_rules").select("shop_id, value").eq("key", key);
  const rows = (data ?? []) as { shop_id: string | null; value: T }[];
  const global = rows.find((r) => r.shop_id === null)?.value ?? null;
  const own = new Map(rows.flatMap((r) => (r.shop_id ? [[r.shop_id, r.value] as const] : [])));
  return (shopId) => (shopId && own.has(shopId) ? (own.get(shopId) ?? null) : global);
}
