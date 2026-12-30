import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getCategories, getShops, rpc } from "@/lib/data";
import { formatBDT, formatBDTCompact } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { groupFromParams, param, periodFromParams, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { SplitBar } from "@/components/app/split-bar";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatCard } from "@/components/app/stat-card";
import { TrendBars } from "@/components/app/trend-bars";
import { GroupFilter, PeriodFilter, SearchFilter, SectionNav, SelectFilter, ShopFilter } from "@/components/app/filters";
import { PrintButton } from "@/components/app/print-button";
import { Breakdown } from "@/components/app/breakdown";
import { DuesAgeing, type AgeingRow } from "@/components/app/dues-ageing";
import { Badge } from "@/components/ui/badge";

type SalesRow = { period: string; shop_id: string; bills: number; items_qty: number; sales_paisa: number; cogs_paisa: number; gross_profit_paisa: number; incentive_qty: number; incentive_cost_paisa: number };
type Pnl = { shop_type: string; sales_paisa: number; returns_paisa: number; net_sales_paisa: number; cogs_paisa: number; gross_profit_paisa: number; expenses_paisa: number; vouchers_paisa?: number; discounts_paisa?: number; net_profit_paisa: number; share_pct: number | null; depot_share_paisa: number | null; partner_share_paisa: number | null };

const n = (v: unknown) => Number(v ?? 0);

export default async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("reports");
  const tc = await getTranslations("common");
  const td = await getTranslations("dues");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const { from, to } = periodFromParams(sp);
  const group = groupFromParams(sp);
  const shops = isDepot ? (await getShops()).filter((s) => s.type !== "depot") : [];
  const shopName = new Map(shops.map((s) => [s.id, s.name]));
  const shopId = isDepot ? (param(sp, "shop") ?? null) : ctx.shop.id;
  const tabs = isDepot
    ? ["depot", "dues", "shops", "sales", "pnl", "products", "categories", "staff", "customers", "incentives", "expenses"]
    : ["sales", "pnl", "purchases", "expenses", "staff", "customers", "incentives", "products", "categories"];
  const tabParam = param(sp, "tab");
  const tab = tabs.includes(tabParam ?? "") ? tabParam! : tabs[0]!;
  const needsShop = isDepot && ["pnl", "staff", "customers", "incentives", "expenses"].includes(tab);
  const args = { p_from: from, p_to: to };
  const searchable = tab === "products" || tab === "customers";
  const q = searchable ? searchTerm(sp).toLowerCase() : "";
  const category = tab === "products" ? (param(sp, "category") ?? null) : null;
  const categories = tab === "products" ? await getCategories() : [];

  let body: React.ReactNode = null;
  if (needsShop && !shopId) {
    body = <EmptyState title={t("pickShop")} />;
  } else if (tab === "depot") {
    const o = (await rpc<Record<string, number>>("depot_overview", args)) ?? {};
    const gross = n(o.received_sales_paisa) - n(o.received_cogs_paisa);
    const soldOn = n(o.received_sales_paisa);
    const margin = soldOn > 0 ? (gross / soldOn) * 100 : null;
    // Eleven equal cards made the reader rank them. These are three questions —
    // what did we make, what are we owed, what is in the warehouse — so they
    // are three blocks, each with the figure it is about on top.
    body = (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 lg:grid-cols-3">
          <StatCard
            size="hero"
            label={t("depotGross")}
            value={formatBDTCompact(gross)}
            hint={margin === null ? undefined : t("margin", { pct: margin.toFixed(1) })}
          />
          <Breakdown
            className="lg:col-span-2"
            title={t("trading")}
            rows={[
              { key: "pur", label: t("companyPurchases"), value: formatBDTCompact(n(o.purchases_paisa)) },
              { key: "inv", label: t("invoiced"), value: formatBDTCompact(n(o.invoiced_paisa)) },
              { key: "rec", label: t("received"), value: formatBDTCompact(soldOn) },
              { key: "cogs", label: t("receivedCogs"), value: formatBDTCompact(n(o.received_cogs_paisa)) },
            ]}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Breakdown
            title={t("collections")}
            totalLabel={t("dues")}
            total={formatBDTCompact(n(o.dues_paisa))}
            rows={[
              { key: "pay", label: t("payments"), value: formatBDTCompact(n(o.payments_paisa)) },
              { key: "cred", label: t("returnCredits"), value: formatBDTCompact(n(o.return_credits_paisa)) },
              {
                key: "off",
                label: t("writtenOff"),
                value: formatBDTCompact(n(o.written_off_paisa)),
                tone: n(o.written_off_paisa) > 0 ? ("warning" as const) : undefined,
              },
            ]}
          />
          <Breakdown
            title={t("atDepot")}
            totalLabel={t("stockValue")}
            total={formatBDTCompact(n(o.stock_value_paisa))}
            rows={[
              {
                key: "dmg",
                label: t("damagedQty"),
                value: n(o.damaged_qty),
                tone: n(o.damaged_qty) > 0 ? ("warning" as const) : undefined,
              },
            ]}
          />
        </div>
      </div>
    );
  } else if (tab === "dues") {
    const rows = (await rpc<AgeingRow[]>("shop_dues_ageing", { p_shop_id: null })) ?? [];
    body = <DuesAgeing rows={rows} />;
  } else if (tab === "shops") {
    type R = { shop_id: string; shop_name: string; shop_type: string; purchases_paisa: number; sales_paisa: number; bills: number; due_paisa: number };
    const rows = (await rpc<R[]>("report_shop_ranking", args)) ?? [];
    body = (
      <DataList rows={rows} rowKey={(r) => r.shop_id} href={(r) => `/shops/${r.shop_id}`}
        mobile={(r) => ({ title: r.shop_name, subtitle: `${t("purchasesCol")} ${formatBDT(n(r.purchases_paisa))}`, right: <Money paisa={n(r.sales_paisa)} />, rightSub: `${t("due")} ${formatBDT(n(r.due_paisa))}` })}
        columns={[
          { key: "name", header: tc("shop"), cell: (r) => r.shop_name },
          { key: "type", header: tc("status"), cell: (r) => <Badge variant="muted">{tc(`shopType.${r.shop_type}` as never)}</Badge> },
          { key: "p", header: t("purchasesCol"), align: "right", cell: (r) => <Money paisa={n(r.purchases_paisa)} /> },
          { key: "s", header: t("sales"), align: "right", cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
          { key: "b", header: t("bills"), align: "right", cell: (r) => n(r.bills) },
          { key: "d", header: t("due"), align: "right", cell: (r) => <Money paisa={n(r.due_paisa)} /> },
        ]} />
    );
  } else if (tab === "sales") {
    const rows = (await rpc<SalesRow[]>("report_sales", { p_shop_id: shopId, ...args, p_group: group })) ?? [];
    const payments = shopId ? ((await rpc<{ method: string; amount_paisa: number; count: number }[]>("report_payments", { p_shop_id: shopId, ...args })) ?? []) : [];
    const sum = (k: keyof SalesRow) => rows.reduce((a, r) => a + n(r[k]), 0);
    // Depot rows come per shop per period, so the trend has to add the shops up
    // before it can draw a day.
    const byPeriod = new Map<string, number>();
    for (const r of rows) byPeriod.set(r.period, (byPeriod.get(r.period) ?? 0) + n(r.sales_paisa));
    const trend = [...byPeriod.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const first = trend[0]?.[0] ?? "";
    const mid = trend[Math.floor(trend.length / 2)]?.[0] ?? "";
    const lastPeriod = trend[trend.length - 1]?.[0] ?? "";
    body = (
      <div className="flex flex-col gap-4">
        {/* Two periods is not a trend, and a chart of two bars is decoration. */}
        {trend.length >= 3 && (
          <Section title={t("trend")}>
            <TrendBars
              bars={trend.map(([period, v]) => ({ key: period, title: `${period} · ${formatBDT(v)}`, value: v }))}
              topLabel={formatBDTCompact(Math.max(...trend.map(([, v]) => v)))}
              axisLabels={[first, mid, lastPeriod]}
              ariaLabel={t("trend")}
            />
          </Section>
        )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label={t("sales")} value={formatBDTCompact(sum("sales_paisa"))} hint={`${sum("bills")} ${t("bills").toLowerCase()}`} />
          <StatCard label={t("cogs")} value={formatBDTCompact(sum("cogs_paisa"))} />
          <StatCard label={t("grossProfit")} value={formatBDTCompact(sum("gross_profit_paisa"))} />
          <StatCard label={t("incentiveCost")} value={formatBDTCompact(sum("incentive_cost_paisa"))} />
        </div>
        <DataList rows={rows} rowKey={(r) => `${r.period}-${r.shop_id}`} empty={<EmptyState title={t("empty")} />}
          footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={sum("sales_paisa")} /></span>}
          mobile={(r) => ({ title: r.period, subtitle: `${isDepot ? `${shopName.get(r.shop_id) ?? ""} · ` : ""}${n(r.bills)} ${t("bills").toLowerCase()}`, right: <Money paisa={n(r.sales_paisa)} />, rightSub: <Money paisa={n(r.gross_profit_paisa)} /> })}
          columns={[
            { key: "p", header: t("period"), cell: (r) => r.period },
            ...(isDepot ? [{ key: "shop", header: tc("shop"), cell: (r: SalesRow) => shopName.get(r.shop_id) ?? "—" }] : []),
            { key: "b", header: t("bills"), align: "right", cell: (r) => n(r.bills) },
            { key: "i", header: t("items"), align: "right", cell: (r) => n(r.items_qty) },
            { key: "s", header: t("sales"), align: "right", cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
            { key: "c", header: t("cogs"), align: "right", cell: (r) => <Money paisa={n(r.cogs_paisa)} /> },
            { key: "g", header: t("grossProfit"), align: "right", cell: (r) => <Money paisa={n(r.gross_profit_paisa)} /> },
          ]} />
        {payments.length > 0 && (() => {
          // One total split by where it came in. As a plain list the reader had
          // to divide in their head to answer "how much of this was cash?",
          // which is the first thing anyone asks of a payment mix.
          const taken = payments.reduce((a, p) => a + n(p.amount_paisa), 0);
          return (
            <SplitBar
              title={t("byMethod")}
              total={formatBDT(taken)}
              slices={payments.map((p) => ({
                key: p.method,
                label: tc(`paymentMethod.${p.method}` as never),
                sub: t("billsCount", { count: n(p.count) }),
                value: n(p.amount_paisa),
                amount: <Money paisa={n(p.amount_paisa)} />,
              }))}
              shares={payments.map((p) => (taken > 0 ? `${Math.round((n(p.amount_paisa) / taken) * 100)}%` : ""))}
            />
          );
        })()}
      </div>
    );
  } else if (tab === "pnl") {
    const p = await rpc<Pnl>("shop_pnl", { p_shop_id: shopId, ...args });
    if (!p) body = <EmptyState title={t("empty")} />;
    else {
      const line = (label: string, v: number, strong = false) => (
        <li className={`flex justify-between px-4 py-2.5 text-sm md:px-6 ${strong ? "bg-surface font-semibold" : ""}`}><span>{label}</span><Money paisa={v} /></li>
      );
      body = (
        <div className="grid gap-4 md:grid-cols-2">
          <Section title={t("tabs.pnl")} bodyClassName="p-0">
            <ul className="divide-y">
              {line(t("sales"), n(p.sales_paisa))}
              {n(p.discounts_paisa) > 0 && line(t("promoDiscounts"), -n(p.discounts_paisa))}
              {line(t("returns"), -n(p.returns_paisa))}
              {line(t("netSales"), n(p.net_sales_paisa), true)}
              {line(t("cogs"), -n(p.cogs_paisa))}
              {line(t("grossProfit"), n(p.gross_profit_paisa), true)}
              {line(t("expenses"), -n(p.expenses_paisa))}
              {n(p.vouchers_paisa) > 0 && line(t("vouchers"), -n(p.vouchers_paisa))}
              {line(t("netProfit"), n(p.net_profit_paisa), true)}
            </ul>
          </Section>
          {p.shop_type === "partnership" && (
            <Section title={tc("shopType.partnership")}>
              {p.share_pct === null ? (
                <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-text">{t("shareNotSet")}</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <StatCard label={t("depotShare", { pct: p.share_pct })} value={formatBDTCompact(n(p.depot_share_paisa))} />
                  <StatCard label={t("partnerShare")} value={formatBDTCompact(n(p.partner_share_paisa))} />
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground">{t("sameForBoth")}</p>
            </Section>
          )}
        </div>
      );
    }
  } else if (tab === "purchases") {
    type R = { period: string; source: string; docs: number; qty: number; amount_paisa: number };
    const rows = (await rpc<R[]>("report_purchases", { p_shop_id: shopId, ...args, p_group: group })) ?? [];
    body = (
      <DataList rows={rows} rowKey={(r) => `${r.period}-${r.source}`} empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.amount_paisa), 0)} /></span>}
        mobile={(r) => ({ title: r.period, subtitle: t(`source.${r.source}` as never), right: <Money paisa={n(r.amount_paisa)} />, rightSub: `${n(r.qty)}` })}
        columns={[
          { key: "p", header: t("period"), cell: (r) => r.period },
          { key: "s", header: tc("details"), cell: (r) => t(`source.${r.source}` as never) },
          { key: "d", header: t("docs"), align: "right", cell: (r) => n(r.docs) },
          { key: "q", header: t("items"), align: "right", cell: (r) => n(r.qty) },
          { key: "a", header: tc("amount"), align: "right", cell: (r) => <Money paisa={n(r.amount_paisa)} /> },
        ]} />
    );
  } else if (tab === "expenses") {
    type R = { category: string; count: number; amount_paisa: number };
    const rows = (await rpc<R[]>("report_expenses", { p_shop_id: shopId, ...args })) ?? [];
    body = (
      <DataList rows={rows} rowKey={(r) => r.category} empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.amount_paisa), 0)} /></span>}
        mobile={(r) => ({ title: r.category, subtitle: String(n(r.count)), right: <Money paisa={n(r.amount_paisa)} /> })}
        columns={[
          { key: "c", header: t("category"), cell: (r) => r.category },
          { key: "n", header: t("docs"), align: "right", cell: (r) => n(r.count) },
          { key: "a", header: tc("amount"), align: "right", cell: (r) => <Money paisa={n(r.amount_paisa)} /> },
        ]} />
    );
  } else if (tab === "staff") {
    type S = { business_date: string; staff_id: string; staff_name: string; method: string; bills: number; amount_paisa: number };
    type H = { business_date: string; user_id: string; display_name: string; sessions: number; first_login: string; last_logout: string; minutes: number; open_session: boolean };
    const [sales, hours] = await Promise.all([
      rpc<S[]>("report_staff_sales", { p_shop_id: shopId, ...args }),
      rpc<H[]>("report_staff_hours", { p_shop_id: shopId, ...args }),
    ]);
    body = (
      <div className="flex flex-col gap-4">
        <Section title={t("staffSales")} bodyClassName="p-0">
          <DataList rows={sales ?? []} rowKey={(r) => `${r.business_date}-${r.staff_id}-${r.method}`} empty={<EmptyState title={t("empty")} />}
            mobile={(r) => ({ title: `${r.staff_name} · ${tc(`paymentMethod.${r.method}` as never)}`, subtitle: formatDate(r.business_date), right: <Money paisa={n(r.amount_paisa)} />, rightSub: `${n(r.bills)}` })}
            columns={[
              { key: "d", header: tc("date"), cell: (r) => formatDate(r.business_date) },
              { key: "s", header: tc("name"), cell: (r) => r.staff_name },
              { key: "m", header: tc("method"), cell: (r) => tc(`paymentMethod.${r.method}` as never) },
              { key: "b", header: t("bills"), align: "right", cell: (r) => n(r.bills) },
              { key: "a", header: tc("amount"), align: "right", cell: (r) => <Money paisa={n(r.amount_paisa)} /> },
            ]} />
        </Section>
        <Section title={t("staffHours")} bodyClassName="p-0">
          <DataList rows={hours ?? []} rowKey={(r) => `${r.business_date}-${r.user_id}`} empty={<EmptyState title={t("empty")} />}
            mobile={(r) => ({ title: r.display_name, subtitle: formatDate(r.business_date), right: `${(n(r.minutes) / 60).toFixed(1)} h`, rightSub: r.open_session ? t("openSession") : undefined })}
            columns={[
              { key: "d", header: tc("date"), cell: (r) => formatDate(r.business_date) },
              { key: "n", header: tc("name"), cell: (r) => r.display_name },
              { key: "f", header: t("firstLogin"), cell: (r) => formatDateTime(r.first_login) },
              { key: "l", header: t("lastSeen"), cell: (r) => (r.open_session ? <Badge variant="info">{t("openSession")}</Badge> : formatDateTime(r.last_logout)) },
              { key: "h", header: t("hours"), align: "right", cell: (r) => (n(r.minutes) / 60).toFixed(1) },
            ]} />
        </Section>
      </div>
    );
  } else if (tab === "customers") {
    type R = { customer_id: string; name: string; phone: string; bills: number; sales_paisa: number; due_paisa: number };
    const rows = ((await rpc<R[]>("report_top_customers", { p_shop_id: shopId, ...args, p_limit: q ? 1000 : 50 })) ?? [])
      .filter((r) => !q || r.name.toLowerCase().includes(q) || (r.phone ?? "").includes(q));
    body = (
      <DataList rows={rows} rowKey={(r) => r.customer_id} href={isDepot ? undefined : (r) => `/customers/${r.customer_id}`} empty={<EmptyState title={q ? tc("noMatch") : t("empty")} />}
        mobile={(r) => ({ title: r.name, subtitle: r.phone, right: <Money paisa={n(r.sales_paisa)} />, rightSub: `${tc("due")} ${formatBDT(n(r.due_paisa))}` })}
        columns={[
          { key: "n", header: tc("name"), cell: (r) => r.name },
          { key: "p", header: tc("phone"), cell: (r) => r.phone },
          { key: "b", header: t("bills"), align: "right", cell: (r) => n(r.bills) },
          { key: "s", header: t("sales"), align: "right", cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
          { key: "d", header: tc("due"), align: "right", cell: (r) => <Money paisa={n(r.due_paisa)} /> },
        ]} />
    );
  } else if (tab === "incentives") {
    type R = { product_id: string; product_name: string; qty: number; cost_paisa: number };
    const rows = (await rpc<R[]>("report_incentives", { p_shop_id: shopId, ...args })) ?? [];
    body = (
      <DataList rows={rows} rowKey={(r) => r.product_id} empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.cost_paisa), 0)} /></span>}
        mobile={(r) => ({ title: r.product_name, subtitle: `${n(r.qty)}`, right: <Money paisa={n(r.cost_paisa)} /> })}
        columns={[
          { key: "n", header: tc("product"), cell: (r) => r.product_name },
          { key: "q", header: tc("qty"), align: "right", cell: (r) => n(r.qty) },
          { key: "c", header: tc("cost"), align: "right", cell: (r) => <Money paisa={n(r.cost_paisa)} /> },
        ]} />
    );
  } else if (tab === "products") {
    type R = { product_id: string; product_name: string; sold_qty: number; sales_paisa: number; shops: number; stock_qty: number };
    const supabase = await db();
    const [moved, { data: kinds }] = await Promise.all([
      rpc<R[]>("report_product_movement", { p_shop_id: shopId, ...args }),
      supabase.from("products").select("id, category_id"),
    ]);
    const kind = new Map(((kinds ?? []) as { id: string; category_id: string | null }[]).map((p) => [p.id, p.category_id]));
    const rows = (moved ?? [])
      .filter((r) => !q || r.product_name.toLowerCase().includes(q))
      .filter((r) => !category || (kind.get(r.product_id) ?? "none") === category);
    body = (
      <DataList rows={rows} rowKey={(r) => r.product_id} empty={<EmptyState title={q || category ? tc("noMatch") : t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.sales_paisa), 0)} /></span>}
        mobile={(r) => ({ title: r.product_name, subtitle: `${t("stockInShops")} ${n(r.stock_qty)}`, right: `${n(r.sold_qty)}`, rightSub: <Money paisa={n(r.sales_paisa)} /> })}
        columns={[
          { key: "n", header: tc("product"), cell: (r) => <span className="flex items-center gap-2">{r.product_name}{n(r.sold_qty) === 0 && n(r.stock_qty) > 0 && <Badge variant="warning">{t("slow")}</Badge>}</span> },
          { key: "q", header: t("sold"), align: "right", cell: (r) => n(r.sold_qty) },
          { key: "s", header: t("sales"), align: "right", cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
          ...(isDepot ? [{ key: "sh", header: t("inShops"), align: "right" as const, cell: (r: R) => n(r.shops) }] : []),
          { key: "st", header: t("stockInShops"), align: "right", cell: (r) => n(r.stock_qty) },
        ]} />
    );
  } else if (tab === "categories") {
    type R = { category_id: string | null; category_name: string | null; products: number; sold_qty: number; sales_paisa: number };
    const rows = (await rpc<R[]>("report_category_sales", { p_shop_id: shopId, ...args })) ?? [];
    const total = rows.reduce((a, r) => a + n(r.sales_paisa), 0);
    const share = (r: R) => (total > 0 ? `${((n(r.sales_paisa) / total) * 100).toFixed(1)}%` : "—");
    const name = (r: R) => r.category_name ?? tc("noCategory");
    body = (
      // Each category opens its products, for the same shop and period.
      <DataList rows={rows} rowKey={(r) => r.category_id ?? "none"} empty={<EmptyState title={t("empty")} />}
        href={(r) => `/reports?${new URLSearchParams({ tab: "products", category: r.category_id ?? "none", from, to, ...(isDepot && shopId ? { shop: shopId } : {}) }).toString()}`}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={total} /></span>}
        mobile={(r) => ({ title: name(r), subtitle: `${t("categoryProducts", { count: n(r.products) })} · ${tc("pieces", { count: n(r.sold_qty) })}`, right: <Money paisa={n(r.sales_paisa)} />, rightSub: share(r) })}
        columns={[
          { key: "c", header: tc("category"), cell: name },
          { key: "p", header: tc("products"), align: "right", cell: (r) => n(r.products) },
          { key: "q", header: t("sold"), align: "right", cell: (r) => n(r.sold_qty) },
          { key: "s", header: t("sales"), align: "right", cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
          { key: "sh", header: t("share"), align: "right", cell: share },
        ]} />
    );
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        // Ageing is always as of today, so a period range would be misleading there.
        description={tab === "dues" ? td("description") : `${formatDate(from)} – ${formatDate(to)}${shopId && isDepot ? ` · ${shopName.get(shopId) ?? ""}` : ""}`}
        actions={<PrintButton />}
      />
      {/* grid-cols-1 is minmax(0,1fr): without it the phone's single implicit
          column grows to the tab strip's full width and the page scrolls sideways. */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-6 print:block">
        <SectionNav value={tab} options={tabs.map((v) => ({ value: v, label: t(`tabs.${v}` as never) }))} />
        <div className="flex min-w-0 flex-col gap-4">
          {/* The controls are a strip of their own, so they stop competing with
              the figures they filter. */}
          {tab !== "dues" && (
            <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-surface px-3 py-3 print:hidden">
              <PeriodFilter from={from} to={to} />
              {isDepot && tab !== "depot" && tab !== "shops" && <ShopFilter shops={shops} value={shopId} allowAll={!needsShop} />}
              {(tab === "sales" || tab === "purchases") && <GroupFilter value={group} />}
              {tab === "products" && categories.length > 0 && (
                <SelectFilter label={tc("category")} paramName="category" value={category} allLabel={tc("allCategories")}
                  options={[...categories.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: tc("noCategory") }]} />
              )}
              {searchable && (
                <div className="flex w-full md:w-auto"><SearchFilter key={tab} placeholder={t(tab === "products" ? "searchProduct" : "searchCustomer")} /></div>
              )}
            </div>
          )}
          {body}
        </div>
      </div>
    </>
  );
}
