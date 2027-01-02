import { docNo } from "@/lib/doc-no";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getShops } from "@/lib/data";
import { spanRange } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { likeTerm, optionalPeriod, param, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/card-section";
import { FilterBar, PeriodFilter, ShopFilter, TabFilter } from "@/components/app/filters";
import { SettleShortage } from "@/components/app/settle-shortage";
import { CompanyReturnForm, MarkDamagedForm } from "./forms";

type Mark = { id: string; qty: number; unit_cost_paisa: number; note: string | null; created_at: string; products: { name: string } | null };
type CompanyReturn = { id: string; return_no: number; supplier_name: string | null; total_cost_paisa: number; created_at: string };
type Shortage = { id: string; qty: number; created_at: string; shop_id: string; checking_reason: string | null; checking_owner: string | null; products: { name: string } | null; depot_invoices: { id: string; invoice_no: number } | null; shops: { name: string } | null };

const LIMIT = 1000;

export default async function DamagedPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("damaged");
  const { formatDateTime, formatDate } = await getDates();
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const tabParam = param(sp, "tab");
  const tab = isDepot && (tabParam === "company" || tabParam === "shortages") ? tabParam : "damaged";
  const supabase = await db();
  const shops = isDepot ? await getShops() : [];
  const shopId = isDepot ? (param(sp, "shop") ?? ctx.depot.id) : ctx.shop.id;

  const term = searchTerm(sp);
  const { from, to } = optionalPeriod(sp);
  const filtered = Boolean(term || from || to);

  const tabs = isDepot ? (
    <TabFilter value={tab} options={[
        { value: "damaged", label: t("tabDamaged") },
        { value: "company", label: t("tabCompany") },
        { value: "shortages", label: t("tabShortages") },
      ]} />
  ) : null;

  if (tab === "company") {
    let query = supabase.from("company_returns").select("id, return_no, supplier_name, total_cost_paisa, created_at").order("created_at", { ascending: false }).limit(LIMIT);
    if (term) query = query.ilike("supplier_name", `%${term.replace(/[%_\\]/g, "\\$&")}%`);
    if (from) query = query.gte("created_at", spanRange(from, from).from.toISOString());
    if (to) query = query.lt("created_at", spanRange(to, to).to.toISOString());
    const { data } = await query;
    const rows = (data ?? []) as CompanyReturn[];
    return (
      <>
        <PageHeader title={t("title")} description={t("description")} />
        {tabs}
        <Section title={t("companyTitle")} className="mb-4">
          <p className="mb-3 text-sm text-muted-foreground">{t("companyBody")}</p>
          <CompanyReturnForm depotId={ctx.depot.id} />
        </Section>
        <FilterBar search={t("supplierSearch")} keys={["from", "to"]} meta={tc("rows", { count: rows.length })}
          note={rows.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}>
          <PeriodFilter from={from} to={to} optional />
        </FilterBar>
        <DataList
          sp={sp}
          rows={rows}
          rowKey={(r) => r.id}
          empty={<EmptyState title={filtered ? tc("noMatch") : t("companyEmpty")} />}
          mobile={(r) => ({ title: t("companyNumber", { no: r.return_no }), subtitle: `${formatDate(r.created_at)} · ${r.supplier_name ?? "—"}`, right: <Money paisa={r.total_cost_paisa} /> })}
          columns={[
            { key: "no", header: "#", sort: (r) => r.return_no, cell: (r) => r.return_no },
            { key: "date", header: tc("date"), sort: (r) => r.created_at, className: "whitespace-nowrap", cell: (r) => formatDate(r.created_at) },
            { key: "supplier", header: t("supplier"), sort: (r) => r.supplier_name, cell: (r) => r.supplier_name ?? "—" },
            { key: "cost", header: tc("cost"), align: "right", sort: (r) => Number(r.total_cost_paisa), cell: (r) => <Money paisa={r.total_cost_paisa} /> },
          ]}
        />
      </>
    );
  }

  if (tab === "shortages") {
    const ts = await getTranslations("shortage");
    const { data } = await supabase.from("invoice_shortages")
      .select("id, qty, created_at, shop_id, checking_reason, checking_owner, products(name), depot_invoices(id, invoice_no), shops(name)")
      .is("resolution", null).order("created_at");
    const all = (data ?? []) as unknown as Shortage[];
    const shopFilter = param(sp, "shop") ?? null;
    const needle = term.toLowerCase();
    const rows = all.filter((s) => (!shopFilter || s.shop_id === shopFilter) && (!needle || (s.products?.name ?? "").toLowerCase().includes(needle)));
    return (
      <>
        <PageHeader title={t("title")} description={t("description")} />
        {tabs}
        <FilterBar search={t("searchPlaceholder")} keys={["shop"]} meta={tc("rows", { count: rows.length })}>
          <ShopFilter shops={shops.filter((s) => s.type !== "depot")} value={shopFilter} />
        </FilterBar>
        {rows.length === 0 ? <EmptyState title={all.length ? tc("noMatch") : t("shortagesEmpty")} /> : (
          <Section bodyClassName="p-0">
            <ul className="divide-y">
              {rows.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-6">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">{s.products?.name} · {s.qty}</span>
                    <span className="text-xs text-muted-foreground">
                      {s.shops?.name} · <Link className="underline" href={`/invoices/${s.depot_invoices?.id}`}>{docNo("invoice", s.depot_invoices?.invoice_no)}</Link> · {formatDate(s.created_at)}
                    </span>
                    {s.checking_reason && (
                      <span className="text-xs text-warning-text">
                        {ts("checkingLine", { reason: ts(`reasons.${s.checking_reason}` as never), owner: s.checking_owner === "shop" ? (s.shops?.name ?? "") : ts("owner.depot") })}
                      </span>
                    )}
                  </div>
                  <SettleShortage shortageId={s.id} product={s.products?.name ?? ""} shop={s.shops?.name ?? ""} qty={s.qty} />
                </li>
              ))}
            </ul>
          </Section>
        )}
      </>
    );
  }

  let query = supabase.from("damage_marks").select(`id, qty, unit_cost_paisa, note, created_at, products${term ? "!inner" : ""}(name)`)
    .eq("shop_id", shopId).order("created_at", { ascending: false }).limit(LIMIT);
  if (term) query = query.or(`name.ilike.${likeTerm(term)}`, { referencedTable: "products" });
  if (from) query = query.gte("created_at", spanRange(from, from).from.toISOString());
  if (to) query = query.lt("created_at", spanRange(to, to).to.toISOString());
  const { data } = await query;
  const marks = (data ?? []) as unknown as Mark[];
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {tabs}
      {isDepot && <FilterBar pinned={<ShopFilter shops={shops} value={shopId} allowAll={false} />} />}
      <Section title={t("markTitle")} className="mb-4">
        <p className="mb-3 text-sm text-muted-foreground">{t("markBody")}</p>
        <MarkDamagedForm shopId={shopId} owners={[ctx.depot.id, shopId]} />
      </Section>
      <FilterBar search={t("searchPlaceholder")} keys={["from", "to"]} meta={tc("rows", { count: marks.length })}
        note={marks.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}>
        <PeriodFilter from={from} to={to} optional />
      </FilterBar>
      <DataList
        sp={sp}
        rows={marks}
        rowKey={(m) => m.id}
        empty={<EmptyState title={filtered ? tc("noMatch") : t("empty")} />}
        mobile={(m) => ({
          title: `${m.products?.name ?? "—"} × ${m.qty}`,
          subtitle: `${formatDateTime(m.created_at)}${m.note ? ` · ${m.note}` : ""}`,
          right: <Money paisa={m.unit_cost_paisa * m.qty} />,
        })}
        columns={[
          { key: "product", header: tc("product"), sort: (m) => m.products?.name, cell: (m) => m.products?.name ?? "—" },
          { key: "date", header: tc("date"), sort: (m) => m.created_at, className: "whitespace-nowrap", cell: (m) => formatDate(m.created_at) },
          { key: "note", header: tc("note"), sort: (m) => m.note, cell: (m) => m.note ?? "—" },
          { key: "qty", header: tc("qty"), align: "right", sort: (m) => m.qty, cell: (m) => m.qty },
          { key: "cost", header: tc("cost"), align: "right", sort: (m) => m.unit_cost_paisa * m.qty, cell: (m) => <Money paisa={m.unit_cost_paisa * m.qty} /> },
        ]}
      />
    </>
  );
}
