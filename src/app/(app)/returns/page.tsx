import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap, getShops } from "@/lib/data";
import { formatDate, formatDateTime } from "@/lib/dates";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatusBadge } from "@/components/app/status-badge";
import { TabFilter } from "@/components/app/filters";
import { Section } from "@/components/app/card-section";
import { Button } from "@/components/ui/button";
import { DecideCustomerReturn } from "./decide-customer-return";

type Row = { id: string; return_no: number; status: string; credit_total_paisa: number; created_at: string; shop_id: string };
type CustomerReturn = {
  id: string; return_no: number; refund_method: string; refund_total_paisa: number; created_at: string; requested_by: string;
  sales: { bill_no: number } | null; customers: { name: string } | null;
  customer_return_items: { id: string; qty: number; condition: string; unit_price_paisa: number; products: { name: string } | null }[];
};

export default async function ReturnsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("returns");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const tab = !isDepot && param(sp, "tab") === "customer" ? "customer" : "depot";
  const supabase = await db();
  const shops = isDepot ? await getShops() : [];
  const shopName = new Map(shops.map((s) => [s.id, s.name]));

  if (tab === "customer") {
    const [{ data }, people] = await Promise.all([
      supabase.from("customer_returns")
        .select("id, return_no, refund_method, refund_total_paisa, created_at, requested_by, sales(bill_no), customers(name), customer_return_items(id, qty, condition, unit_price_paisa, products(name))")
        .eq("shop_id", ctx.shop.id).eq("status", "pending").order("created_at"),
      getProfilesMap(),
    ]);
    const rows = (data ?? []) as unknown as CustomerReturn[];
    return (
      <>
        <PageHeader title={t("title")} />
        <TabFilter value={tab} options={[{ value: "depot", label: t("toDepot") }, { value: "customer", label: t("customerReturns") }]} />
        {rows.length === 0 ? <EmptyState title={t("customer.empty")} /> : (
          <div className="flex flex-col gap-3">
            {rows.map((r) => (
              <Section
                key={r.id}
                title={`${t("number", { no: r.return_no })} · ${t("customer.bill", { no: r.sales?.bill_no ?? 0 })}`}
                actions={<DecideCustomerReturn returnId={r.id} />}
              >
                <p className="mb-2 text-sm text-muted-foreground">
                  {formatDateTime(r.created_at)} · {t("customer.requestedBy", { name: people.get(r.requested_by) ?? "—" })}
                  {r.customers?.name ? ` · ${r.customers.name}` : ""}
                </p>
                <ul className="mb-2 divide-y rounded-lg border text-sm">
                  {r.customer_return_items.map((i) => (
                    <li key={i.id} className="flex justify-between px-3 py-2">
                      <span>{i.products?.name} × {i.qty} · {tc(`condition.${i.condition}` as never)}</span>
                      <Money paisa={i.unit_price_paisa * i.qty} />
                    </li>
                  ))}
                </ul>
                <p className="flex justify-between text-sm font-semibold">
                  <span>{t(`customer.refundMethod.${r.refund_method}` as never)}</span>
                  <Money paisa={r.refund_total_paisa} />
                </p>
              </Section>
            ))}
          </div>
        )}
      </>
    );
  }

  let q = supabase.from("shop_returns").select("id, return_no, status, credit_total_paisa, created_at, shop_id").order("status").order("created_at", { ascending: false }).limit(200);
  if (!isDepot) q = q.eq("shop_id", ctx.shop.id);
  const { data } = await q;
  const rows = (data ?? []) as Row[];
  const newButton = !isDepot ? <Button asChild><Link href="/returns/new"><Plus /> {t("new")}</Link></Button> : undefined;

  return (
    <>
      <PageHeader title={isDepot ? t("fromShops") : t("title")} actions={newButton} />
      {!isDepot && <TabFilter value={tab} options={[{ value: "depot", label: t("toDepot") }, { value: "customer", label: t("customerReturns") }]} />}
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/returns/${r.id}`}
        empty={<EmptyState title={t("empty")} action={newButton} />}
        mobile={(r) => ({
          title: `${t("number", { no: r.return_no })}${isDepot ? ` · ${shopName.get(r.shop_id) ?? ""}` : ""}`,
          subtitle: formatDate(r.created_at),
          right: <Money paisa={r.credit_total_paisa} />,
          rightSub: <StatusBadge status={r.status} />,
        })}
        columns={[
          { key: "no", header: "#", cell: (r) => r.return_no },
          { key: "date", header: tc("date"), cell: (r) => formatDate(r.created_at) },
          ...(isDepot ? [{ key: "shop", header: tc("shop"), cell: (r: Row) => shopName.get(r.shop_id) ?? "—" }] : []),
          { key: "credit", header: t("creditTotal"), align: "right", cell: (r) => <Money paisa={r.credit_total_paisa} /> },
          { key: "status", header: tc("status"), cell: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}
