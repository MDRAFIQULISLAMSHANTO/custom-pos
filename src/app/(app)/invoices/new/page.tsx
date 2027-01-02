import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { getRuleLookup, getShops, rpc } from "@/lib/data";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { InvoiceForm, type BillingMode } from "./invoice-form";

export default async function NewInvoicePage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin");
  const t = await getTranslations("invoices");
  const sp = await searchParams;
  const [all, billingOf, dues] = await Promise.all([
    getShops(),
    getRuleLookup<BillingMode>("partnership_billing_mode"),
    rpc<{ shop_id: string; due_paisa: number }[]>("shop_dues"),
  ]);
  const owes = new Map((dues ?? []).map((d) => [d.shop_id, Number(d.due_paisa)]));
  const shops = all.filter((s) => s.type !== "depot" && s.is_active);
  // The form says what the shop will owe, so it reads D2 the way create_depot_invoice does:
  // own business always on arrival, a partnership by its own rule or else the global one.
  const billing = (s: (typeof shops)[number]): BillingMode =>
    s.type === "own_business" ? "on_arrival" : (billingOf(s.id) ?? "after_sale");
  return (
    <>
      <PageHeader title={t("newTitle")} description={t("newHint")} backHref="/invoices" backLabel={t("title")} />
      <InvoiceForm
        depotId={ctx.depot.id}
        shops={shops.map((s) => ({ id: s.id, name: s.name, type: s.type, billing: billing(s), owes: owes.get(s.id) ?? 0 }))}
        initialShop={param(sp, "shop") ?? ""}
      />
    </>
  );
}
