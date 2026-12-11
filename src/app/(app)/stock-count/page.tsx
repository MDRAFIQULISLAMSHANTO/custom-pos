import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getShops } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Toolbar } from "@/components/app/card-section";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { ShopFilter } from "@/components/app/filters";
import { StartCountButton } from "./start-count";

type Row = { id: string; count_no: number; status: string; created_at: string; submitted_at: string | null };

export default async function StockCountsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("stockCount");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const shops = isDepot ? await getShops() : [];
  const shopId = isDepot ? (param(sp, "shop") ?? ctx.depot.id) : ctx.shop.id;
  const canRun = isDepot || ctx.shop.type === "own_business";
  const supabase = await db();
  const { data } = await supabase.from("stock_counts").select("id, count_no, status, created_at, submitted_at").eq("shop_id", shopId).order("created_at", { ascending: false });
  const rows = (data ?? []) as Row[];
  return (
    <>
      <PageHeader title={t("title")} description={canRun ? t("description") : t("viewOnly")} actions={canRun ? <StartCountButton shopId={shopId} /> : undefined} />
      <Toolbar meta={tc("rows", { count: rows.length })}>
        {isDepot && <ShopFilter shops={shops} value={shopId} allowAll={false} />}
      </Toolbar>
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/stock-count/${r.id}`}
        empty={<EmptyState title={t("empty")} />}
        mobile={(r) => ({ title: t("number", { no: r.count_no }), subtitle: formatDate(r.created_at), right: <StatusBadge status={r.status} /> })}
        columns={[
          { key: "no", header: "#", cell: (r) => r.count_no },
          { key: "date", header: tc("date"), cell: (r) => formatDate(r.created_at) },
          { key: "status", header: tc("status"), cell: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}
