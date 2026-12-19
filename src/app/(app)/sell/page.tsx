import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getBalances, getCategories, getProducts, getRule } from "@/lib/data";
import type { Customer } from "@/lib/types";
import { Register } from "./register";

export async function generateMetadata() {
  const t = await getTranslations("sell");
  return { title: t("title") };
}

export default async function SellPage() {
  const ctx = await requireRole("shop_admin", "staff");
  const supabase = await db();
  const [products, balances, { data: customers }, { data: dues }, incentiveMode, categories] = await Promise.all([
    getProducts([ctx.depot.id, ctx.shop.id]),
    getBalances(ctx.shop.id),
    supabase.from("customers").select("*").eq("shop_id", ctx.shop.id).eq("is_active", true).order("name"),
    supabase.rpc("customer_dues", { p_shop_id: ctx.shop.id }),
    getRule<string>("incentive_mode", ctx.shop.id),
    getCategories(),
  ]);
  const dueMap = Object.fromEntries(((dues ?? []) as { customer_id: string; due_paisa: number }[]).map((d) => [d.customer_id, Number(d.due_paisa)]));
  return (
    <Register
      shopId={ctx.shop.id}
      readOnly={ctx.shop.status !== "active"}
      products={products.map((p) => ({
        id: p.id, name: p.name, barcode: p.barcode,
        retail: p.retail_price_paisa, wholesale: p.wholesale_price_paisa,
        stock: balances.get(p.id)?.saleable_qty ?? 0,
        categoryId: p.category_id,
      }))}
      categories={categories}
      customers={((customers ?? []) as Customer[]).map((c) => ({ ...c, due: dueMap[c.id] ?? 0 }))}
      incentivesEnabled={incentiveMode === "free_item"}
    />
  );
}
