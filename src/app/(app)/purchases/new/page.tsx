import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { PurchaseForm } from "./purchase-form";

export default async function NewPurchasePage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  if (ctx.shop.type === "partnership") redirect("/purchases");
  const t = await getTranslations("purchases");
  const supabase = await db();
  const { data: suppliers } = await supabase
    .from("suppliers")
    .select("name")
    .eq("shop_id", ctx.shop.id)
    .eq("is_active", true)
    .order("name");
  return (
    <>
      <PageHeader title={t("newTitle")} backHref="/purchases" backLabel={t("title")} />
      <PurchaseForm shopId={ctx.shop.id} suppliers={(suppliers ?? []).map((s) => s.name)} />
    </>
  );
}
