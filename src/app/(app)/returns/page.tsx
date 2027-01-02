import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap, getShops } from "@/lib/data";
import { spanRange } from "@/lib/dates";
import { docNo, docNumber } from "@/lib/doc-no";
import { getDates } from "@/lib/server-dates";
import { optionalPeriod, param, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, PeriodFilter, SelectFilter, ShopFilter, TabFilter } from "@/components/app/filters";
import { Section } from "@/components/app/card-section";
import { Button } from "@/components/ui/button";
import { DecideCustomerReturn } from "./decide-customer-return";

type Row = { id: string; ref_no: number; status: string; credit_total_paisa: number; created_at: string; shop_id: string; shop_return_items: { qty: number }[] };
type CustomerReturn = {
  id: string; return_no: number; status: string; refund_method: string; refund_total_paisa: number; created_at: string; requested_by: string;
  sales: { bill_no: number } | null; customers: { name: string; phone: string | null } | null;
  customer_return_items: { id: string; qty: number; condition: string; refund_paisa: number; products: { name: string } | null }[];
};

const LIMIT = 1000;
/** A return waits to be inspected, then it is credited. */
const stateOf = (status: string) => (status === "pending" ? "waiting_inspection" : "credited");
const units = (r: Row) => r.shop_return_items.reduce((a, i) => a + i.qty, 0);

export default async function ReturnsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("returns");
  const { formatDateTime, formatDate } = await getDates();
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const tab = !isDepot && param(sp, "tab") === "customer" ? "customer" : "depot";
  const supabase = await db();
  const shops = isDepot ? await getShops() : [];
  const shopName = new Map(shops.map((s) => [s.id, s.name]));
  const ts = await getTranslations("status");
  const term = searchTerm(sp);
  const { from, to } = optionalPeriod(sp);
  const statuses = tab === "customer" ? ["pending", "approved", "rejected"] : ["pending", "inspected"];
  const status = pick(sp, "status", statuses);
  const statusFilter = (
    <SelectFilter label={tc("show")} paramName="status" value={status} allLabel={tc("all")}
      options={statuses.map((v) => ({ value: v, label: ts((tab === "customer" ? v : stateOf(v)) as never) }))} />
  );
  const periodFilter = <PeriodFilter from={from} to={to} optional />;

  if (tab === "customer") {
    let query = supabase.from("customer_returns")
      .select("id, return_no, status, refund_method, refund_total_paisa, created_at, requested_by, sales(bill_no), customers(name, phone), customer_return_items(id, qty, condition, refund_paisa, products(name))")
      .eq("shop_id", ctx.shop.id).order("created_at", { ascending: false }).limit(LIMIT);
    if (status) query = query.eq("status", status);
    if (from) query = query.gte("created_at", spanRange(from, from).from.toISOString());
    if (to) query = query.lt("created_at", spanRange(to, to).to.toISOString());
    const [{ data }, people] = await Promise.all([query, getProfilesMap()]);
    const all = (data ?? []) as unknown as CustomerReturn[];
    const needle = term.toLowerCase().replace(/^#/, "");
    const rows = all
      .filter((r) => !needle || String(r.sales?.bill_no ?? "") === needle || String(r.return_no) === needle
        || (r.customers?.name ?? "").toLowerCase().includes(needle) || (r.customers?.phone ?? "").includes(needle))
      // What waits for an answer comes first.
      .sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
    const filtered = Boolean(needle || status || from || to);
    return (
      <>
        <PageHeader title={t("title")} description={t("shopHint")} />
        <TabFilter value={tab} options={[{ value: "depot", label: t("toDepot") }, { value: "customer", label: t("customerReturns") }]} />
        <FilterBar search={t("customerSearch")} keys={["status", "from", "to"]} meta={tc("rows", { count: rows.length })}
          note={all.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}>
          {statusFilter}
          {periodFilter}
        </FilterBar>
        {rows.length === 0 ? <EmptyState title={filtered ? tc("noMatch") : t("customer.empty")} /> : (
          <div className="flex flex-col gap-3">
            {rows.map((r) => (
              <Section
                key={r.id}
                title={`${t("customerReturn")} · ${t("customer.bill", { no: r.sales?.bill_no ?? 0 })}`}
                actions={r.status === "pending" ? <DecideCustomerReturn returnId={r.id} /> : <StatusBadge status={r.status} />}
              >
                <p className="mb-2 text-sm text-muted-foreground">
                  {formatDateTime(r.created_at)} · {t("customer.requestedBy", { name: people.get(r.requested_by) ?? "—" })}
                  {r.customers?.name ? ` · ${r.customers.name}` : ""}
                </p>
                <ul className="mb-2 divide-y rounded-lg border text-sm">
                  {r.customer_return_items.map((i) => (
                    <li key={i.id} className="flex justify-between px-3 py-2">
                      <span>{i.products?.name} × {i.qty} · {tc(`condition.${i.condition}` as never)}</span>
                      <Money paisa={i.refund_paisa} />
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

  let q = supabase.from("shop_returns").select("id, ref_no, status, credit_total_paisa, created_at, shop_id, shop_return_items(qty)").order("status").order("created_at", { ascending: false }).limit(LIMIT);
  if (!isDepot) q = q.eq("shop_id", ctx.shop.id);
  const shopFilter = isDepot ? (param(sp, "shop") ?? null) : null;
  if (shopFilter) q = q.eq("shop_id", shopFilter);
  if (status) q = q.eq("status", status);
  if (from) q = q.gte("created_at", spanRange(from, from).from.toISOString());
  if (to) q = q.lt("created_at", spanRange(to, to).to.toISOString());
  if (term) {
    const no = docNumber("return", term);
    const named = shops.filter((s) => s.name.toLowerCase().includes(term.toLowerCase())).map((s) => s.id).slice(0, 100);
    const any = [...(no !== null ? [`ref_no.eq.${no}`] : []), ...(named.length ? [`shop_id.in.(${named.join(",")})`] : [])];
    q = any.length ? q.or(any.join(",")) : q.eq("ref_no", 0);
  }
  const filtered = Boolean(shopFilter || status || from || to || term);
  const { data } = await q;
  const rows = (data ?? []) as Row[];
  const newButton = !isDepot ? <Button asChild><Link href="/returns/new"><Plus /> {t("new")}</Link></Button> : undefined;

  return (
    <>
      <PageHeader title={t("title")} description={isDepot ? t("depotHint") : t("shopHint")} actions={newButton} />
      {!isDepot && <TabFilter value={tab} options={[{ value: "depot", label: t("toDepot") }, { value: "customer", label: t("customerReturns") }]} />}
      <FilterBar search={isDepot ? t("searchPlaceholder") : t("searchNumber")} keys={["shop", "status", "from", "to"]} meta={t("count", { count: rows.length })}
        note={rows.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}>
        {isDepot && <ShopFilter shops={shops.filter((s) => s.type !== "depot")} value={shopFilter} />}
        {statusFilter}
        {periodFilter}
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/returns/${r.id}`}
        empty={filtered ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={newButton} />}
        mobile={(r) => ({
          title: `${docNo("return", r.ref_no)}${isDepot ? ` · ${shopName.get(r.shop_id) ?? ""}` : ""}`,
          subtitle: `${formatDate(r.created_at)} · ${tc("pieces", { count: units(r) })}`,
          right: <Money paisa={r.credit_total_paisa} />,
          rightSub: <StatusBadge status={stateOf(r.status)} />,
        })}
        columns={[
          { key: "no", header: t("reference"), sort: (r) => r.ref_no, className: "whitespace-nowrap", cell: (r) => docNo("return", r.ref_no) },
          { key: "date", header: t("sentDate"), sort: (r) => r.created_at, className: "whitespace-nowrap", cell: (r) => formatDate(r.created_at) },
          ...(isDepot ? [{ key: "shop", header: tc("shop"), sort: (r: Row) => shopName.get(r.shop_id), cell: (r: Row) => shopName.get(r.shop_id) ?? "—" }] : []),
          { key: "units", header: t("units"), align: "right", sort: units, cell: units },
          { key: "credit", header: t("credit"), align: "right", sort: (r) => Number(r.credit_total_paisa), cell: (r) => <Money paisa={r.credit_total_paisa} /> },
          { key: "status", header: tc("status"), sort: (r) => r.status, cell: (r) => <StatusBadge status={stateOf(r.status)} /> },
        ]}
      />
    </>
  );
}
