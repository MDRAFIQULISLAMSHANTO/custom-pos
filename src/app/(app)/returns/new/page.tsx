import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { PageHeader } from "@/components/app/page-header";
import { ReturnForm } from "./return-form";

export default async function NewReturnPage() {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("returns");
  return (
    <>
      <PageHeader title={t("newTitle")} description={t("newBody")} backHref="/returns" backLabel={t("title")} />
      <ReturnForm shopId={ctx.shop.id} depotId={ctx.depot.id} />
    </>
  );
}
