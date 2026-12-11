import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { formatDateTime, todayDhaka } from "@/lib/dates";
import { periodFromParams, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Toolbar } from "@/components/app/card-section";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { PeriodFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";

type Row = { id: string; bill_no: number; total_paisa: number; items_qty: number; created_at: string; staff_id: string; price_type: string; customers: { name: string } | null };

export default async function SalesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("sales");
  const tc = await getTranslations("common");
  const isStaff = ctx.role === "staff";
  const { from, to } = isStaff ? { from: todayDhaka(), to: todayDhaka() } : periodFromParams(await searchParams, "today");
  const supabase = await db();
  const [{ data }, people] = await Promise.all([
    supabase.from("sales").select("id, bill_no, total_paisa, items_qty, created_at, staff_id, price_type, customers(name)")
      .eq("shop_id", ctx.shop.id).gte("business_date", from).lte("business_date", to).order("created_at", { ascending: false }).limit(500),
    getProfilesMap(),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const total = rows.reduce((a, r) => a + r.total_paisa, 0);
  return (
    <>
      <PageHeader title={isStaff ? t("staffTitle") : t("title")} description={`${tc("items", { count: rows.length })} · ${formatBDT(total)}`} />
      <Toolbar meta={tc("rows", { count: rows.length })}>
        {!isStaff && <PeriodFilter from={from} to={to} />}
      </Toolbar>
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/sales/${r.id}`}
        empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={total} /></span>}
        mobile={(r) => ({
          title: `${t("bill", { no: r.bill_no })} · ${r.customers?.name ?? t("walkIn")}`,
          subtitle: `${formatDateTime(r.created_at)} · ${people.get(r.staff_id) ?? ""}`,
          right: <Money paisa={r.total_paisa} />,
          rightSub: r.price_type === "wholesale" ? tc("priceType.wholesale") : undefined,
        })}
        columns={[
          { key: "bill", header: "#", cell: (r) => r.bill_no },
          { key: "time", header: tc("time"), cell: (r) => formatDateTime(r.created_at) },
          { key: "customer", header: t("customer"), cell: (r) => r.customers?.name ?? t("walkIn") },
          { key: "staff", header: t("staff"), cell: (r) => people.get(r.staff_id) ?? "—" },
          { key: "price", header: t("priceType"), cell: (r) => r.price_type === "wholesale" ? <Badge variant="info">{tc("priceType.wholesale")}</Badge> : tc("priceType.retail") },
          { key: "items", header: tc("qty"), align: "right", cell: (r) => r.items_qty },
          { key: "total", header: tc("total"), align: "right", cell: (r) => <Money paisa={r.total_paisa} /> },
        ]}
      />
    </>
  );
}
