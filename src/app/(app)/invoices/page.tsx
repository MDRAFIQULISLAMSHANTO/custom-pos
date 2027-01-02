import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getShops } from "@/lib/data";
import { spanRange } from "@/lib/dates";
import { docNo, docNumber } from "@/lib/doc-no";
import { getDates } from "@/lib/server-dates";
import { optionalPeriod, param, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, PeriodFilter, SelectFilter, ShopFilter } from "@/components/app/filters";
import { Button } from "@/components/ui/button";
import { InvoiceStatus } from "./invoice-status";

type Row = {
  id: string; invoice_no: number; status: string; total_paisa: number; received_total_paisa: number | null;
  created_at: string; shop_id: string; depot_invoice_items: { qty: number; received_qty: number | null }[];
};

const LIMIT = 1000;
const STATUS = { sent: "sent", received: "received", short: "received_with_shortage", cancelled: "cancelled" } as const;

export default async function InvoicesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("invoices");
  const { formatDate } = await getDates();
  const tc = await getTranslations("common");
  const ts = await getTranslations("status");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const shops = isDepot ? (await getShops()).filter((s) => s.type !== "depot") : [];
  const shopFilter = isDepot ? (param(sp, "shop") ?? null) : ctx.shop.id;
  const shopName = new Map(shops.map((s) => [s.id, s.name]));
  const { from, to } = optionalPeriod(sp);
  const term = searchTerm(sp);
  const status = pick(sp, "status", Object.keys(STATUS)) as keyof typeof STATUS | null;

  const supabase = await db();
  let q = supabase.from("depot_invoices")
    .select("id, invoice_no, status, total_paisa, received_total_paisa, created_at, shop_id, depot_invoice_items(qty, received_qty)")
    .order("created_at", { ascending: false }).limit(LIMIT);
  if (shopFilter) q = q.eq("shop_id", shopFilter);
  if (status) q = q.eq("status", STATUS[status]);
  if (from) q = q.gte("created_at", spanRange(from, from).from.toISOString());
  if (to) q = q.lt("created_at", spanRange(to, to).to.toISOString());
  if (term) {
    const no = docNumber("invoice", term);
    const named = shops.filter((s) => s.name.toLowerCase().includes(term.toLowerCase())).map((s) => s.id).slice(0, 100);
    const any = [...(no !== null ? [`invoice_no.eq.${no}`] : []), ...(named.length ? [`shop_id.in.(${named.join(",")})`] : [])];
    q = any.length ? q.or(any.join(",")) : q.eq("invoice_no", 0);
  }
  const filtered = Boolean(from || to || term || status || (isDepot && shopFilter));
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];
  const units = (r: Row) => r.depot_invoice_items.reduce((a, i) => a + i.qty, 0);
  const missing = (r: Row) => r.depot_invoice_items.reduce((a, i) => a + (i.received_qty === null ? 0 : i.qty - i.received_qty), 0);
  const worth = (r: Row) => Number(r.received_total_paisa ?? r.total_paisa);
  const state = (r: Row) => <InvoiceStatus status={r.status} missing={missing(r)} forShop={!isDepot} />;
  const newButton = isDepot ? <Button asChild><Link href="/invoices/new"><Plus /> {t("new")}</Link></Button> : undefined;

  return (
    <>
      <PageHeader title={t("title")} description={isDepot ? t("depotHint") : t("shopHint")} actions={newButton} />
      <FilterBar
        search={isDepot ? t("searchPlaceholder") : t("searchNumber")}
        keys={["shop", "status", "from", "to"]}
        meta={t("count", { count: rows.length })}
        note={rows.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}
      >
        {isDepot && <ShopFilter shops={shops} value={shopFilter} />}
        <SelectFilter label={tc("show")} paramName="status" value={status} allLabel={tc("all")}
          options={[
            { value: "sent", label: isDepot ? ts("sent") : ts("ready") },
            { value: "received", label: ts("received") },
            { value: "short", label: ts("received_with_shortage") },
            { value: "cancelled", label: ts("cancelled") },
          ]} />
        <PeriodFilter from={from} to={to} optional />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/invoices/${r.id}`}
        empty={filtered ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={newButton} />}
        mobile={(r) => ({
          title: `${docNo("invoice", r.invoice_no)}${isDepot ? ` · ${shopName.get(r.shop_id) ?? ""}` : ""}`,
          subtitle: `${formatDate(r.created_at)} · ${tc("pieces", { count: units(r) })}`,
          right: <Money paisa={worth(r)} />,
          rightSub: state(r),
        })}
        columns={[
          { key: "no", header: t("invoice"), sort: (r) => r.invoice_no, className: "whitespace-nowrap", cell: (r) => docNo("invoice", r.invoice_no) },
          { key: "date", header: t("sentOn"), sort: (r) => r.created_at, className: "whitespace-nowrap", cell: (r) => formatDate(r.created_at) },
          ...(isDepot ? [{ key: "shop", header: tc("shop"), sort: (r: Row) => shopName.get(r.shop_id), cell: (r: Row) => shopName.get(r.shop_id) ?? "—" }] : []),
          { key: "units", header: t("units"), align: "right", sort: units, cell: units },
          { key: "total", header: tc("total"), align: "right", sort: worth, cell: (r) => <Money paisa={worth(r)} /> },
          { key: "status", header: tc("status"), sort: (r) => r.status, cell: state },
          ...(!isDepot ? [{ key: "act", header: "", align: "right" as const, cell: (r: Row) => r.status === "sent" && (
            <Button size="sm" variant="outline" asChild><Link href={`/invoices/${r.id}`}>{t("receive")}</Link></Button>
          ) }] : []),
        ]}
      />
    </>
  );
}
