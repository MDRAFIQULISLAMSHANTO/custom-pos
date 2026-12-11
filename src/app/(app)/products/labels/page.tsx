import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { getProducts } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { LabelSheet } from "./label-sheet";

export default async function LabelsPage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("products");
  const owners = ctx.role === "depot_admin" ? [ctx.depot.id] : [ctx.depot.id, ctx.shop.id];
  const products = await getProducts(owners);
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("labels.title")} description={t("labels.description")} backHref="/products" backLabel={t("title")} />
      </div>
      <LabelSheet products={products} />
    </>
  );
}
