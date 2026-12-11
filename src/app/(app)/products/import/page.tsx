import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { getShops } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { ImportForm } from "./import-form";

export default async function ImportPage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("products");
  const shops = ctx.role === "depot_admin" ? await getShops() : [];
  const ownerOptions = ctx.role === "depot_admin" ? [ctx.depot.id] : ctx.shop.type === "own_business" ? [ctx.shop.id] : [];
  const stockShops = ctx.role === "depot_admin"
    ? shops.map((s) => ({ id: s.id, name: s.name }))
    : ctx.shop.type === "own_business" ? [{ id: ctx.shop.id, name: ctx.shop.name }] : [];
  return (
    <>
      <PageHeader title={t("import.title")} backHref="/products" backLabel={t("title")} />
      <ImportForm ownerShopId={ownerOptions[0] ?? null} stockShops={stockShops} />
    </>
  );
}
