import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { formatDateTime } from "@/lib/dates";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Facts } from "@/components/app/card-section";
import { StatusBadge } from "@/components/app/status-badge";
import { InspectForm } from "./inspect-form";

export type ReturnItem = {
  id: string; qty: number; condition: "good" | "damaged"; unit_credit_paisa: number; credit_billing_mode: string;
  restocked_qty: number | null; damaged_qty: number | null; products: { name: string } | null;
};

export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("returns");
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: r }, { data: items }] = await Promise.all([
    supabase.from("shop_returns").select("*, shops!shop_returns_shop_id_fkey(name)").eq("id", id).maybeSingle(),
    supabase.from("shop_return_items").select("id, qty, condition, unit_credit_paisa, credit_billing_mode, restocked_qty, damaged_qty, products(name)").eq("return_id", id).order("id"),
  ]);
  if (!r) notFound();
  const rows = (items ?? []) as unknown as ReturnItem[];
  const shop = r.shops as unknown as { name: string } | null;
  const canInspect = ctx.role === "depot_admin" && r.status === "pending";

  return (
    <>
      <PageHeader title={t("number", { no: r.return_no })} description={`${shop?.name ?? ""} · ${formatDateTime(r.created_at)}`} backHref="/returns" backLabel={t("title")} />
      <Facts
        items={[
          { label: tc("status"), value: <StatusBadge status={r.status} /> },
          { label: t("creditTotal"), value: <Money paisa={r.credit_total_paisa} /> },
        ]}
      >
        {r.note && <div className="col-span-full"><dt className="meta-label">{tc("note")}</dt><dd>{r.note}</dd></div>}
      </Facts>
      {canInspect ? (
        <InspectForm returnId={r.id} items={rows} />
      ) : (
        <DataList
          rows={rows}
          rowKey={(i) => i.id}
          mobile={(i) => ({
            title: i.products?.name ?? "—",
            subtitle: `${i.qty} · ${t("reported")} ${tc(`condition.${i.condition}`)}${i.restocked_qty !== null ? ` · ${t("restock")} ${i.restocked_qty} / ${t("damaged")} ${i.damaged_qty}` : ""}`,
            right: <Money paisa={i.credit_billing_mode === "on_arrival" ? i.unit_credit_paisa * i.qty : 0} />,
          })}
          columns={[
            { key: "name", header: tc("product"), cell: (i) => i.products?.name ?? "—" },
            { key: "qty", header: tc("qty"), align: "right", cell: (i) => i.qty },
            { key: "cond", header: t("reported"), cell: (i) => tc(`condition.${i.condition}`) },
            { key: "restock", header: t("restock"), align: "right", cell: (i) => i.restocked_qty ?? "—" },
            { key: "damaged", header: t("damaged"), align: "right", cell: (i) => i.damaged_qty ?? "—" },
            { key: "credit", header: t("credit"), align: "right", cell: (i) => (i.credit_billing_mode === "on_arrival" ? <Money paisa={i.unit_credit_paisa * i.qty} /> : <span className="text-xs text-muted-foreground">{t("afterSaleNoCredit")}</span>) },
          ]}
        />
      )}
    </>
  );
}
