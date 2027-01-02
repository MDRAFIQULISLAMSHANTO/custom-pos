import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getRule } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { PurchaseForm } from "./purchase-form";

export default async function NewPurchasePage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  if (ctx.shop.type === "partnership") redirect("/purchases");
  const t = await getTranslations("purchases");
  const supabase = await db();
  const [{ data: suppliers }, terms] = await Promise.all([
    supabase.from("suppliers").select("name, payment_terms_days").eq("shop_id", ctx.shop.id).eq("is_active", true).order("name"),
    getRule<number | string>("supplier_terms_days", ctx.shop.id),
  ]);
  return (
    <>
      <PageHeader title={t("newTitle")} description={t("newHint")} backHref="/purchases" backLabel={t("title")} />
      <PurchaseForm
        shopId={ctx.shop.id}
        suppliers={(suppliers ?? []).map((s) => ({ name: s.name as string, terms: s.payment_terms_days as number | null }))}
        defaultTerms={Number(terms ?? 30)}
      />
    </>
  );
}
