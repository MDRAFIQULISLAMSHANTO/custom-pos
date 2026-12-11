import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { getShops } from "@/lib/data";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { InvoiceForm } from "./invoice-form";

export default async function NewInvoicePage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin");
  const t = await getTranslations("invoices");
  const sp = await searchParams;
  const shops = (await getShops()).filter((s) => s.type !== "depot" && s.is_active);
  return (
    <>
      <PageHeader title={t("newTitle")} backHref="/invoices" backLabel={t("title")} />
      <InvoiceForm depotId={ctx.depot.id} shops={shops.map((s) => ({ id: s.id, name: s.name, type: s.type }))} initialShop={param(sp, "shop") ?? ""} />
    </>
  );
}
