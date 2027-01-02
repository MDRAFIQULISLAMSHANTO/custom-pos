import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap, getShops } from "@/lib/data";
import { spanRange } from "@/lib/dates";
import { docNo, docNumber } from "@/lib/doc-no";
import { getDates } from "@/lib/server-dates";
import { optionalPeriod, param, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, PeriodFilter, SelectFilter, ShopFilter } from "@/components/app/filters";
import { StartCountButton } from "./start-count";

type Row = {
  id: string; ref_no: number; shop_id: string; status: string; created_at: string; started_by: string | null; submitted_by: string | null;
  stock_count_items: { count: number }[];
};

const LIMIT = 500;

const STATUSES = ["open", "submitted", "approved", "rejected"];
/** In the words of a count: a submitted one waits, a rejected one is to be counted again. */
const STATE: Record<string, string> = { open: "counting", submitted: "waiting_approval", rejected: "recount" };
const stateOf = (status: string) => STATE[status] ?? status;

export default async function StockCountsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("stockCount");
  const { formatDate } = await getDates();
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const shops = isDepot ? await getShops() : [];
  const shopFilter = isDepot ? (param(sp, "shop") ?? null) : ctx.shop.id;
  const shopName = new Map(shops.map((s) => [s.id, s.name]));
  const term = searchTerm(sp);
  const canRun = isDepot || ctx.shop.type === "own_business";
  const supabase = await db();
  const ts = await getTranslations("status");
  const status = pick(sp, "status", STATUSES);
  const { from, to } = optionalPeriod(sp);
  let query = supabase.from("stock_counts").select("id, ref_no, shop_id, status, created_at, started_by, submitted_by, stock_count_items(count)").order("ref_no", { ascending: false }).limit(LIMIT);
  if (shopFilter) query = query.eq("shop_id", shopFilter);
  if (term) {
    const no = docNumber("count", term);
    const named = shops.filter((s) => s.name.toLowerCase().includes(term.toLowerCase())).map((s) => s.id).slice(0, 100);
    const any = [...(no !== null ? [`ref_no.eq.${no}`] : []), ...(named.length ? [`shop_id.in.(${named.join(",")})`] : [])];
    query = any.length ? query.or(any.join(",")) : query.eq("ref_no", 0);
  }
  if (status) query = query.eq("status", status);
  if (from) query = query.gte("created_at", spanRange(from, from).from.toISOString());
  if (to) query = query.lt("created_at", spanRange(to, to).to.toISOString());
  const [{ data }, people] = await Promise.all([query, getProfilesMap()]);
  const filtered = Boolean(status || from || to || term || (isDepot && shopFilter));
  const rows = (data ?? []) as Row[];
  const by = (r: Row) => people.get(r.submitted_by ?? r.started_by ?? "") ?? "—";
  const products = (r: Row) => r.stock_count_items[0]?.count ?? 0;
  return (
    <>
      <PageHeader title={t("title")} description={isDepot ? t("depotHint") : canRun ? t("description") : t("viewOnly")}
        actions={canRun ? <StartCountButton shopId={isDepot ? (shopFilter ?? ctx.depot.id) : ctx.shop.id} shops={isDepot ? shops.filter((s) => s.is_active).map((s) => ({ id: s.id, name: s.name })) : undefined} /> : undefined} />
      <FilterBar
        search={isDepot ? t("searchDepot") : t("searchShop")}
        keys={["shop", "status", "from", "to"]}
        meta={t("count", { count: rows.length })}
        note={rows.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}
      >
        {isDepot && <ShopFilter shops={shops} value={shopFilter} />}
        <SelectFilter label={tc("show")} paramName="status" value={status} allLabel={tc("all")}
          options={STATUSES.map((v) => ({ value: v, label: ts(stateOf(v) as never) }))} />
        <PeriodFilter from={from} to={to} optional />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/stock-count/${r.id}`}
        empty={<EmptyState title={filtered ? tc("noMatch") : t("empty")} />}
        mobile={(r) => ({
          title: `${docNo("count", r.ref_no)}${isDepot ? ` · ${shopName.get(r.shop_id) ?? ""}` : ""}`,
          subtitle: `${formatDate(r.created_at)} · ${by(r)}`,
          right: <StatusBadge status={stateOf(r.status)} />,
        })}
        columns={[
          { key: "no", header: t("countWord"), sort: (r) => r.ref_no, className: "whitespace-nowrap", cell: (r) => docNo("count", r.ref_no) },
          ...(isDepot ? [{ key: "shop", header: tc("shop"), sort: (r: Row) => shopName.get(r.shop_id), cell: (r: Row) => shopName.get(r.shop_id) ?? "—" }] : []),
          { key: "date", header: tc("date"), sort: (r) => r.created_at, className: "whitespace-nowrap", cell: (r) => formatDate(r.created_at) },
          { key: "by", header: t("countedBy"), sort: by, cell: by },
          { key: "items", header: tc("products"), align: "right", sort: products, cell: products },
          { key: "status", header: tc("status"), sort: (r) => r.status, cell: (r) => <StatusBadge status={stateOf(r.status)} /> },
        ]}
      />
    </>
  );
}
