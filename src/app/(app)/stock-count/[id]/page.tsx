import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getProducts, rpc } from "@/lib/data";
import { formatDateTime } from "@/lib/dates";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/card-section";
import { StatusBadge } from "@/components/app/status-badge";
import { CountSheet, DecideCount } from "./count-sheet";

type ReportRow = {
  product_id: string; product_name: string; received_qty: number; returned_qty: number; sold_qty: number; other_qty: number;
  expected_qty: number; counted_qty: number; missing_qty: number; unit_cost_paisa: number; missing_value_paisa: number;
};
type DutyRow = { user_id: string; display_name: string; sessions: number; hours: number };

export default async function StockCountPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("stockCount");
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const { data: count } = await supabase.from("stock_counts").select("*, shops(name, type)").eq("id", id).maybeSingle();
  if (!count) notFound();
  const shop = count.shops as unknown as { name: string; type: string };
  const canRun = ctx.role === "depot_admin" || shop.type === "own_business";

  if (count.status === "open") {
    const [{ data: items }, products] = await Promise.all([
      supabase.from("stock_count_items").select("product_id, counted_qty").eq("count_id", id),
      getProducts([ctx.depot.id, count.shop_id]),
    ]);
    return (
      <>
        <PageHeader title={t("number", { no: count.count_no })} description={`${shop.name} · ${t("period", { date: formatDateTime(count.period_from) })}`} backHref="/stock-count" backLabel={t("title")} />
        <CountSheet
          countId={id}
          canEdit={canRun}
          products={products.map((p) => ({ id: p.id, name: p.name, barcode: p.barcode }))}
          initial={Object.fromEntries(((items ?? []) as { product_id: string; counted_qty: number }[]).map((i) => [i.product_id, i.counted_qty]))}
          depotId={ctx.depot.id}
          shopId={count.shop_id}
        />
      </>
    );
  }

  const [report, duty] = await Promise.all([
    rpc<ReportRow[]>("stock_count_report", { p_count_id: id }),
    rpc<DutyRow[]>("stock_count_staff", { p_count_id: id }),
  ]);
  const rows = report ?? [];
  const totalMissing = rows.reduce((a, r) => a + Number(r.missing_value_paisa), 0);

  return (
    <>
      <PageHeader
        title={t("number", { no: count.count_no })}
        description={`${shop.name} · ${t("period", { date: formatDateTime(count.period_from) })}`}
        backHref="/stock-count"
        backLabel={t("title")}
        actions={count.status === "submitted" && canRun ? <DecideCount countId={id} /> : <StatusBadge status={count.status} />}
      />
      <Section title={t("report")} className="mb-4" bodyClassName="p-0">
        <DataList
          rows={rows}
          rowKey={(r) => r.product_id}
          footer={<span className="flex justify-between"><span>{t("totalMissing")}</span><Money paisa={totalMissing} /></span>}
          mobile={(r) => ({
            title: r.product_name,
            subtitle: `${t("expected")} ${r.expected_qty} · ${t("counted")} ${r.counted_qty}`,
            right: <span className={r.missing_qty > 0 ? "text-danger-text" : r.missing_qty < 0 ? "text-success-text" : ""}>{r.missing_qty}</span>,
            rightSub: <Money paisa={Number(r.missing_value_paisa)} />,
          })}
          columns={[
            { key: "name", header: tc("product"), cell: (r) => r.product_name },
            { key: "recv", header: t("received"), align: "right", cell: (r) => r.received_qty },
            { key: "ret", header: t("returned"), align: "right", cell: (r) => r.returned_qty },
            { key: "sold", header: t("sold"), align: "right", cell: (r) => r.sold_qty },
            { key: "other", header: t("other"), align: "right", cell: (r) => r.other_qty },
            { key: "exp", header: t("expected"), align: "right", cell: (r) => r.expected_qty },
            { key: "cnt", header: t("counted"), align: "right", cell: (r) => r.counted_qty },
            { key: "miss", header: t("missing"), align: "right", cell: (r) => <span className={r.missing_qty > 0 ? "text-danger-text font-semibold" : ""}>{r.missing_qty}</span> },
            { key: "val", header: t("missingValue"), align: "right", cell: (r) => <Money paisa={Number(r.missing_value_paisa)} /> },
          ]}
        />
      </Section>
      <Section title={t("onDuty")} bodyClassName="p-0">
        <ul className="divide-y">
          {(duty ?? []).map((d) => (
            <li key={d.user_id} className="flex justify-between px-4 py-2.5 text-sm md:px-5">
              <span className="font-medium">{d.display_name}</span>
              <span className="text-muted-foreground">{t("sessions", { count: d.sessions })} · {t("hours", { hours: d.hours })}</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
