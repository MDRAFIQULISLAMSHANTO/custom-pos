import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getBalances, getCategories, getProducts, getRule, readAll, rpc } from "@/lib/data";
import type { CashDrawers, Customer } from "@/lib/types";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { ShiftPanel } from "@/components/app/shift-panel";
import { ClipboardCheck } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Register } from "./register";

export async function generateMetadata() {
  const t = await getTranslations("sell");
  return { title: t("title") };
}

export default async function SellPage() {
  const ctx = await requireRole("shop_admin", "staff");
  const supabase = await db();
  const [products, balances, customers, dues, incentiveMode, categories, drawers, { data: opening }] = await Promise.all([
    getProducts([ctx.depot.id, ctx.shop.id]),
    getBalances(ctx.shop.id),
    readAll<Customer>((a, b) => supabase.from("customers").select("*").eq("shop_id", ctx.shop.id).eq("is_active", true).order("name").order("id").range(a, b)),
    readAll<{ customer_id: string; due_paisa: number }>((a, b) => supabase.rpc("customer_dues", { p_shop_id: ctx.shop.id }).order("customer_id").range(a, b)),
    getRule<string>("incentive_mode", ctx.shop.id),
    getCategories(),
    rpc<CashDrawers>("cash_drawers", { p_shop_id: ctx.shop.id }),
    supabase.from("shops").select("needs_opening, opening_signed_at").eq("id", ctx.shop.id).maybeSingle(),
  ]);
  // The database refuses the sale in both cases; say why before a bill is built.
  if (ctx.shop.status === "active" && opening?.needs_opening && !opening.opening_signed_at) {
    const t = await getTranslations("opening");
    const admin = ctx.role === "shop_admin";
    return (
      <EmptyState
        icon={<ClipboardCheck className="size-6" aria-hidden />}
        title={t("sellBlocked")}
        description={admin ? t("sellBlockedAdmin") : t("sellBlockedStaff")}
        action={admin ? <Button asChild><Link href="/opening">{t("title")}</Link></Button> : undefined}
      />
    );
  }
  if (ctx.shop.status === "active" && drawers?.required && !drawers.drawers.some((d) => d.mine)) {
    const t = await getTranslations("sell");
    return (
      <>
        <PageHeader title={t("title")} />
        <div className="md:max-w-xl"><ShiftPanel shopId={ctx.shop.id} state={drawers} /></div>
      </>
    );
  }
  const dueMap = Object.fromEntries(dues.map((d) => [d.customer_id, Number(d.due_paisa)]));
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
      customers={customers.map((c) => ({ ...c, due: dueMap[c.id] ?? 0 }))}
      incentivesEnabled={incentiveMode === "free_item"}
    />
  );
}
