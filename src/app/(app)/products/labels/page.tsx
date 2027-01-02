import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { param, type SearchParams } from "@/lib/params";
import { getBalances, getCategories, getProducts } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { LabelSheet } from "./label-sheet";

export default async function LabelsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("products");
  const owners = ctx.role === "depot_admin" ? [ctx.depot.id] : [ctx.depot.id, ctx.shop.id];
  const [products, balances, categories] = await Promise.all([getProducts(owners), getBalances(ctx.shop.id), getCategories()]);
  const asked = param(await searchParams, "product");
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("labels.title")} description={t("labels.description")} backHref="/products" backLabel={t("title")} />
      </div>
      <LabelSheet
        start={products.find((p) => p.id === asked && p.barcode)?.id}
        shopName={ctx.shop.name}
        categories={categories}
        products={products.map((p) => ({
          id: p.id, name: p.name, barcode: p.barcode, retail: p.retail_price_paisa,
          stock: balances.get(p.id)?.saleable_qty ?? 0, categoryId: p.category_id,
        }))}
      />
    </>
  );
}
