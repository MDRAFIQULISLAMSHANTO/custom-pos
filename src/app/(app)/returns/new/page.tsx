import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { rpc } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { ReturnForm } from "./return-form";

export default async function NewReturnPage() {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("returns");
  const dues = await rpc<{ shop_id: string; due_paisa: number }[]>("shop_dues");
  return (
    <>
      <PageHeader title={t("newTitle")} description={t("newBody")} backHref="/returns" backLabel={t("title")} />
      <ReturnForm shopId={ctx.shop.id} depotId={ctx.depot.id} owes={Number(dues?.find((d) => d.shop_id === ctx.shop.id)?.due_paisa ?? 0)} />
    </>
  );
}
