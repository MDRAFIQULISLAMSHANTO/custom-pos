import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getShops } from "@/lib/data";
import { formatDate, spanRange } from "@/lib/dates";
import { optionalPeriod, param, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, PeriodFilter, ShopFilter, TabFilter } from "@/components/app/filters";
import { Button } from "@/components/ui/button";

type Row = { id: string; invoice_no: number; status: string; billing_mode: string; total_paisa: number; received_total_paisa: number | null; created_at: string; shop_id: string };

const LIMIT = 200;

export default async function InvoicesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("invoices");
  const tc = await getTranslations("common");
  const ts = await getTranslations("status");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const shops = isDepot ? (await getShops()).filter((s) => s.type !== "depot") : [];
  const shopFilter = isDepot ? (param(sp, "shop") ?? null) : ctx.shop.id;
  const supabase = await db();
  let q = supabase.from("depot_invoices").select("id, invoice_no, status, billing_mode, total_paisa, received_total_paisa, created_at, shop_id")
    .order("created_at", { ascending: false }).limit(LIMIT);
  if (shopFilter) q = q.eq("shop_id", shopFilter);
  const { from, to } = optionalPeriod(sp);
  if (from) q = q.gte("created_at", spanRange(from, from).from.toISOString());
  if (to) q = q.lt("created_at", spanRange(to, to).to.toISOString());
  const term = searchTerm(sp);
  // An invoice is asked for by its number; "#12" and "12" are the same one.
  if (term) q = q.eq("invoice_no", Number(term.replace(/\D/g, "").slice(0, 15)) || 0);
  const filtered = Boolean(from || to || term || (isDepot && shopFilter));
  const { data } = await q;
  const all = (data ?? []) as Row[];
  // Status is the question actually asked of this list — "what is still
  // coming?", "what arrived short?" — so it leads as a tab bar rather than
  // being something the reader filters for by eye down a status column.
  const tab = param(sp, "tab") ?? "all";
  const rows = tab === "all" ? all : all.filter((r) => (tab === "shortage" ? r.status === "received_with_shortage" : r.status === tab));
  const count = (s: string) => (s === "all" ? all.length : all.filter((r) => (s === "shortage" ? r.status === "received_with_shortage" : r.status === s)).length);
  const shopName = new Map(shops.map((s) => [s.id, s.name]));
  const newButton = isDepot ? <Button asChild><Link href="/invoices/new"><Plus /> {t("new")}</Link></Button> : undefined;

  return (
    <>
      <PageHeader title={isDepot ? t("depotTitle") : t("shopTitle")} actions={newButton} />
      <TabFilter
        value={tab}
        label={tc("status")}
        options={[
          { value: "all", label: tc("all"), count: count("all") },
          { value: "sent", label: ts("sent"), count: count("sent") },
          { value: "received", label: ts("received"), count: count("received") },
          { value: "shortage", label: ts("received_with_shortage"), count: count("shortage") },
        ]}
      />
      <FilterBar
        search={t("searchPlaceholder")}
        keys={["shop", "from", "to"]}
        meta={tc("rows", { count: rows.length })}
        note={all.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}
      >
        {isDepot && <ShopFilter shops={shops} value={shopFilter} />}
        <PeriodFilter from={from} to={to} optional />
      </FilterBar>
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/invoices/${r.id}`}
        empty={filtered || tab !== "all" ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={newButton} />}
        mobile={(r) => ({
          title: `#${r.invoice_no}${isDepot ? ` · ${shopName.get(r.shop_id) ?? ""}` : ""}`,
          subtitle: formatDate(r.created_at),
          right: <Money paisa={r.received_total_paisa ?? r.total_paisa} />,
          rightSub: <StatusBadge status={r.status} />,
        })}
        columns={[
          { key: "no", header: "#", cell: (r) => r.invoice_no },
          { key: "date", header: tc("date"), cell: (r) => formatDate(r.created_at) },
          ...(isDepot ? [{ key: "shop", header: tc("shop"), cell: (r: Row) => shopName.get(r.shop_id) ?? "—" }] : []),
          { key: "billing", header: t("billingMode"), cell: (r) => t(`billing.${r.billing_mode}` as never) },
          { key: "total", header: t("ordered"), align: "right", cell: (r) => <Money paisa={r.total_paisa} /> },
          { key: "received", header: t("receivedTotal"), align: "right", cell: (r) => <Money paisa={r.received_total_paisa} /> },
          { key: "status", header: tc("status"), cell: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}
