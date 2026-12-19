import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { getRuleLookup, getShops } from "@/lib/data";
import type { BillingMode } from "./invoice-form";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { InvoiceForm } from "./invoice-form";

export default async function NewInvoicePage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin");
  const t = await getTranslations("invoices");
  const sp = await searchParams;
  const [all, billingOf] = await Promise.all([getShops(), getRuleLookup<BillingMode>("partnership_billing_mode")]);
  const shops = all.filter((s) => s.type !== "depot" && s.is_active);
  // The form says what the shop will owe, so it reads D2 the way create_depot_invoice does:
  // own business always on arrival, a partnership by its own rule or else the global one.
  const billing = (s: (typeof shops)[number]): BillingMode =>
    s.type === "own_business" ? "on_arrival" : (billingOf(s.id) ?? "after_sale");
  return (
    <>
      <PageHeader title={t("newTitle")} backHref="/invoices" backLabel={t("title")} />
      <InvoiceForm depotId={ctx.depot.id} shops={shops.map((s) => ({ id: s.id, name: s.name, type: s.type, billing: billing(s) }))} initialShop={param(sp, "shop") ?? ""} />
    </>
  );
}
