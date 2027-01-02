import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BarChart3, HandCoins, LayoutGrid, ReceiptText, ShoppingCart, Tag, TrendingDown } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getCategories, getShops, readAll, rpc } from "@/lib/data";
import { formatBDT, toTakaInput } from "@/lib/money";
import { chartScale } from "@/lib/chart";
import type { CsvCell } from "@/lib/csv";
import { addDaysToDate, daysBetween } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { groupFromParams, param, periodFromParams, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { SplitBar } from "@/components/app/split-bar";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { Notice } from "@/components/app/notice";
import { StatCard } from "@/components/app/stat-card";
import { SalesChart, type ChartPoint } from "@/components/app/sales-chart";
import { FilterBar, GroupFilter, PeriodFilter, SelectFilter, ShopFilter, TabFilter } from "@/components/app/filters";
import { PrintButton } from "@/components/app/print-button";
import { PrintExportMenu } from "@/components/app/print-export-menu";
import { Breakdown } from "@/components/app/breakdown";
import { DuesAgeing, type AgeingRow } from "@/components/app/dues-ageing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type SalesRow = { period: string; shop_id: string; bills: number; items_qty: number; sales_paisa: number; cogs_paisa: number; gross_profit_paisa: number; incentive_qty: number; incentive_cost_paisa: number };
type Pnl = { shop_type: string; sales_paisa: number; returns_paisa: number; net_sales_paisa: number; cogs_paisa: number; gross_profit_paisa: number; expenses_paisa: number; vouchers_paisa?: number; discounts_paisa?: number; net_profit_paisa: number; share_pct: number | null; depot_share_paisa: number | null; partner_share_paisa: number | null };

/** public.shops_pnl: one shop, or every shop the reader may see. */
type AllPnl = Omit<Pnl, "shop_type" | "share_pct" | "depot_share_paisa" | "partner_share_paisa"> & { shops: number; private_shops: number };
type Summary = { totals: { bills: number; sales_paisa: number }; by_method: { method: string; amount_paisa: number }[] };

/** The most bars a chart can hold; a longer period is drawn month by month. */
const MAX_BARS = 62;

const n = (v: unknown) => Number(v ?? 0);

export default async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("reports");
  const { formatDateTime, formatDate, formatMonth, formatTick } = await getDates();
  const tc = await getTranslations("common");
  const td = await getTranslations("dues");
  const sp = await searchParams;
  const isDepot = ctx.role === "depot_admin";
  const { from, to } = periodFromParams(sp);
  const group = groupFromParams(sp);
  const shops = isDepot ? (await getShops()).filter((s) => s.type !== "depot") : [];
  const shopName = new Map(shops.map((s) => [s.id, s.name]));
  const shopId = isDepot ? (param(sp, "shop") ?? null) : ctx.shop.id;
  // The reports everyone opens are tabs; the rest wait in one list beside them.
  const partner = isDepot || ctx.shop.type === "partnership";
  const main = ["overview", "sales", "products", "pnl", ...(partner ? ["share"] : []), "staff"];
  const more = isDepot ? ["dues", "depot", "categories", "customers", "incentives", "expenses"] : ["categories", "customers", "incentives", "expenses", "purchases"];
  const tab = pick(sp, "tab", [...main, ...more]) ?? "overview";
  const needsShop = isDepot && ["staff", "customers", "incentives", "expenses"].includes(tab);
  const args = { p_from: from, p_to: to };
  const shopLabel = isDepot ? (shopId ? (shopName.get(shopId) ?? "") : tc("allShops")) : ctx.shop.name;
  const scope = t("shopAndRange", { shop: shopLabel, from: formatDate(from), to: formatDate(to) });
  const periodLabel = (p: string) => (p.length === 10 ? formatDate(p) : p.length === 7 ? formatMonth(p) : p);
  /** What goes into the file: the rows of the report on screen, the heading row first. */
  let csv: CsvCell[][] | null = null;
  const searchable = tab === "products" || tab === "customers";
  const q = searchable ? searchTerm(sp).toLowerCase() : "";
  const category = tab === "products" ? (param(sp, "category") ?? null) : null;
  const categories = tab === "products" ? await getCategories() : [];

  let body: React.ReactNode = null;
  if (needsShop && !shopId) {
    body = <EmptyState title={t("pickShop")} />;
  } else if (tab === "overview") {
    type R = { shop_id: string; shop_name: string; shop_type: string; purchases_paisa: number; sales_paisa: number; bills: number; due_paisa: number };
    const [pnl, summary, ranking] = await Promise.all([
      rpc<AllPnl>("shops_pnl", { p_shop_id: shopId, ...args }),
      rpc<Summary>("dashboard_sales", { p_shop_id: shopId, ...args, p_group: "year" }),
      isDepot && !shopId ? rpc<R[]>("report_shop_ranking", args) : null,
    ]);
    const bills = n(summary?.totals.bills);
    const sales = n(pnl?.sales_paisa) - n(pnl?.discounts_paisa);
    const rows = [...(ranking ?? [])].sort((a, b) => n(b.sales_paisa) - n(a.sales_paisa));
    const owes = (r: R) => (n(r.due_paisa) < 0 ? <span className="whitespace-nowrap">{tc("advance")} <Money paisa={-n(r.due_paisa)} /></span> : <Money paisa={n(r.due_paisa)} />);
    if (ranking) csv = [["shop", "type", "sales", "bills", "bought_from_depot", "owes_depot"], ...rows.map((r): CsvCell[] => [r.shop_name, r.shop_type, toTakaInput(n(r.sales_paisa)), n(r.bills), toTakaInput(n(r.purchases_paisa)), toTakaInput(n(r.due_paisa))])];
    body = (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          <StatCard icon={ShoppingCart} label={t("sales")} value={formatBDT(sales)}
            hint={n(pnl?.returns_paisa) > 0 ? t("afterDiscounts", { amount: formatBDT(n(pnl?.returns_paisa)) }) : t("afterDiscountsOnly")} />
          <StatCard icon={HandCoins} label={t("grossProfit")} value={formatBDT(n(pnl?.gross_profit_paisa))} hint={t("grossHint")} />
          <StatCard icon={ReceiptText} label={t("bills")} value={bills.toLocaleString("en-IN")} hint={bills > 0 ? t("average", { amount: formatBDT(Math.round(sales / bills)) }) : t("noBills")} />
          <StatCard icon={Tag} label={t("discounts")} value={formatBDT(n(pnl?.discounts_paisa))} hint={t("alreadyOff")} />
        </div>
        {ranking && (
          <Section title={t("compareShops")} bodyClassName="p-0">
            <p className="-mt-3 px-4 pb-3 text-sm text-muted-foreground md:-mt-4 md:px-6">{t("compareNote")}</p>
            <DataList sp={sp} printAll rows={rows} rowKey={(r) => r.shop_id} href={(r) => `/shops/${r.shop_id}`}
              empty={<EmptyState title={t("empty")} />}
              mobile={(r) => ({ title: r.shop_name, subtitle: t("billsCount", { count: n(r.bills) }), right: <Money paisa={n(r.sales_paisa)} />, rightSub: <>{t("due")} {owes(r)}</> })}
              footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.sales_paisa), 0)} /></span>}
              columns={[
                { key: "name", header: tc("shop"), sort: (r) => r.shop_name, cell: (r) => r.shop_name },
                { key: "type", header: t("shopType"), sort: (r) => r.shop_type, cell: (r) => tc(`shopType.${r.shop_type}` as never) },
                { key: "sales", header: t("sales"), align: "right", sort: (r) => n(r.sales_paisa), cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
                { key: "bills", header: t("bills"), align: "right", sort: (r) => n(r.bills), cell: (r) => n(r.bills) },
                { key: "bought", header: t("bought"), align: "right", sort: (r) => n(r.purchases_paisa), cell: (r) => <Money paisa={n(r.purchases_paisa)} /> },
                { key: "due", header: t("due"), align: "right", sort: (r) => n(r.due_paisa), cell: owes },
              ]} />
          </Section>
        )}
      </div>
    );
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
            value={formatBDT(gross)}
            hint={margin === null ? undefined : t("margin", { pct: margin.toFixed(1) })}
          />
          <Breakdown
            className="lg:col-span-2"
            title={t("trading")}
            rows={[
              { key: "pur", label: t("companyPurchases"), value: formatBDT(n(o.purchases_paisa)) },
              { key: "inv", label: t("invoiced"), value: formatBDT(n(o.invoiced_paisa)) },
              { key: "rec", label: t("received"), value: formatBDT(soldOn) },
              { key: "cogs", label: t("receivedCogs"), value: formatBDT(n(o.received_cogs_paisa)) },
            ]}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Breakdown
            title={t("collections")}
            totalLabel={t("dues")}
            total={formatBDT(n(o.dues_paisa))}
            rows={[
              { key: "pay", label: t("payments"), value: formatBDT(n(o.payments_paisa)) },
              { key: "cred", label: t("returnCredits"), value: formatBDT(n(o.return_credits_paisa)) },
              {
                key: "off",
                label: t("writtenOff"),
                value: formatBDT(n(o.written_off_paisa)),
                tone: n(o.written_off_paisa) > 0 ? ("warning" as const) : undefined,
              },
            ]}
          />
          <Breakdown
            title={t("atDepot")}
            totalLabel={t("stockValue")}
            total={formatBDT(n(o.stock_value_paisa))}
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
    const [rows, dues] = await Promise.all([
      rpc<AgeingRow[]>("shop_dues_ageing", { p_shop_id: null }),
      rpc<{ due_paisa: number }[]>("shop_dues"),
    ]);
    // Paid ahead by one shop is not owed less by another: the two figures stay apart, as on the dashboard.
    body = <DuesAgeing rows={rows ?? []} sp={sp} advance={(dues ?? []).reduce((a, d) => a + Math.max(0, -n(d.due_paisa)), 0)} />;
  } else if (tab === "sales") {
    const rows = (await rpc<SalesRow[]>("report_sales", { p_shop_id: shopId, ...args, p_group: group })) ?? [];
    const payments: { method: string; amount_paisa: number; count?: number }[] = shopId
      ? ((await rpc<{ method: string; amount_paisa: number; count: number }[]>("report_payments", { p_shop_id: shopId, ...args })) ?? [])
      : ((await rpc<Summary>("dashboard_sales", { p_shop_id: null, ...args, p_group: "year" }))?.by_method ?? []);
    const sum = (k: keyof SalesRow) => rows.reduce((a, r) => a + n(r[k]), 0);
    csv = [["period", ...(isDepot ? ["shop"] : []), "bills", "pieces", "sales", "cost_of_goods", "gross_profit"], ...rows.map((r): CsvCell[] => [
      r.period, ...(isDepot ? [shopName.get(r.shop_id)] : []), n(r.bills), n(r.items_qty), toTakaInput(n(r.sales_paisa)), toTakaInput(n(r.cogs_paisa)), toTakaInput(n(r.gross_profit_paisa))])];
    // One bar per day, empty days included; a long period is drawn by month.
    const byDay = group === "day" && daysBetween(from, to) < MAX_BARS;
    const sold = new Map<string, number>();
    for (const r of rows) {
      const key = group === "day" && !byDay ? r.period.slice(0, 7) : r.period;
      sold.set(key, (sold.get(key) ?? 0) + n(r.sales_paisa));
    }
    const keys: string[] = [];
    if (byDay) for (let d = from; d <= to; d = addDaysToDate(d, 1)) keys.push(d);
    else keys.push(...[...sold.keys()].sort());
    const points: ChartPoint[] = keys.map((k) => ({
      key: k, label: periodLabel(k), tick: byDay ? formatTick(k, keys.length) : periodLabel(k), amount: formatBDT(sold.get(k) ?? 0), value: sold.get(k) ?? 0,
    }));
    body = (
      <div className="flex flex-col gap-4">
        {points.length > 1 && (
          <SalesChart id="sales-over-time" title={t("trend")} note={t("trendNote")} hint={t("chartHint")} points={points} scale={chartScale(points.map((p) => p.value))}
            empty={t("empty")} tableLabel={t("asTable")} columns={[t("period"), t("sales")]} />
        )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label={t("sales")} value={formatBDT(sum("sales_paisa"))} hint={`${sum("bills")} ${t("bills").toLowerCase()}`} />
          <StatCard label={t("cogs")} value={formatBDT(sum("cogs_paisa"))} />
          <StatCard label={t("grossProfit")} value={formatBDT(sum("gross_profit_paisa"))} />
          <StatCard label={t("incentiveCost")} value={formatBDT(sum("incentive_cost_paisa"))} />
        </div>
        <div>
        <FilterBar pinned={<GroupFilter value={group} />} meta={tc("rows", { count: rows.length })} />
        <DataList sp={sp} printAll rows={rows} rowKey={(r) => `${r.period}-${r.shop_id}`} empty={<EmptyState title={t("empty")} />}
          footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={sum("sales_paisa")} /></span>}
          mobile={(r) => ({ title: periodLabel(r.period), subtitle: `${isDepot ? `${shopName.get(r.shop_id) ?? ""} · ` : ""}${n(r.bills)} ${t("bills").toLowerCase()}`, right: <Money paisa={n(r.sales_paisa)} />, rightSub: <Money paisa={n(r.gross_profit_paisa)} /> })}
          columns={[
            { key: "p", header: t("period"), sort: (r) => r.period, className: "whitespace-nowrap", cell: (r) => periodLabel(r.period) },
            ...(isDepot ? [{ key: "shop", header: tc("shop"), sort: (r: SalesRow) => shopName.get(r.shop_id), cell: (r: SalesRow) => shopName.get(r.shop_id) ?? "—" }] : []),
            { key: "b", header: t("bills"), align: "right", sort: (r) => n(r.bills), cell: (r) => n(r.bills) },
            { key: "i", header: t("items"), align: "right", sort: (r) => n(r.items_qty), cell: (r) => n(r.items_qty) },
            { key: "s", header: t("sales"), align: "right", sort: (r) => n(r.sales_paisa), cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
            { key: "c", header: t("cogs"), align: "right", sort: (r) => n(r.cogs_paisa), cell: (r) => <Money paisa={n(r.cogs_paisa)} /> },
            { key: "g", header: t("grossProfit"), align: "right", sort: (r) => n(r.gross_profit_paisa), cell: (r) => <Money paisa={n(r.gross_profit_paisa)} /> },
          ]} />
        </div>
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
                sub: p.count === undefined ? undefined : t("billsCount", { count: n(p.count) }),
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
    const p = await rpc<AllPnl>("shops_pnl", { p_shop_id: shopId, ...args });
    if (!p) body = <EmptyState title={t("empty")} />;
    else {
      const lines: { label: string; v: number; strong?: boolean }[] = [
        { label: t("grossSales"), v: n(p.sales_paisa) },
        { label: t("discounts"), v: -n(p.discounts_paisa) },
        { label: t("returns"), v: -n(p.returns_paisa) },
        { label: t("netSales"), v: n(p.net_sales_paisa), strong: true },
        { label: t("cogs"), v: -n(p.cogs_paisa) },
        { label: t("grossProfit"), v: n(p.gross_profit_paisa), strong: true },
        { label: t("vouchers"), v: -n(p.vouchers_paisa) },
        { label: t("expenses"), v: -n(p.expenses_paisa) },
        { label: t("netProfit"), v: n(p.net_profit_paisa), strong: true },
      ];
      csv = [["line", "amount"], ...lines.map((l): CsvCell[] => [l.label, toTakaInput(l.v)])];
      body = (
        <div className="flex max-w-3xl flex-col gap-4">
          {n(p.private_shops) > 0 && <Notice tone="info">{t("privateBooks", { count: n(p.private_shops) })}</Notice>}
          <Section title={t("tabs.pnl")}>
            <p className="-mt-3 mb-4 text-sm text-muted-foreground md:-mt-4">{scope}</p>
            <Lines rows={lines} head={[t("line"), tc("amount")]} />
          </Section>
        </div>
      );
    }
  } else if (tab === "share") {
    const partners = shops.filter((s) => s.type === "partnership");
    const chosen = isDepot ? partners.find((s) => s.id === shopId)?.id : shopId;
    const p = chosen ? await rpc<Pnl>("shop_pnl", { p_shop_id: chosen, ...args }) : null;
    if (!p) body = <EmptyState title={isDepot && !chosen ? (partners.length ? t("pickPartner") : t("noPartners")) : t("empty")} />;
    else {
      const lines = [
        { label: t("grossProfit"), v: n(p.gross_profit_paisa) },
        { label: t("vouchers"), v: -n(p.vouchers_paisa) },
        { label: t("expenses"), v: -n(p.expenses_paisa) },
        { label: t("profitToShare"), v: n(p.net_profit_paisa), strong: true },
      ];
      csv = [["line", "amount"], ...lines.map((l): CsvCell[] => [l.label, toTakaInput(l.v)]),
        ...(p.share_pct === null ? [] : [[t("depotShare", { pct: p.share_pct }), toTakaInput(n(p.depot_share_paisa))], [t("partnerShare"), toTakaInput(n(p.partner_share_paisa))]])];
      body = (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Section title={t("tabs.share")}>
            <p className="-mt-3 mb-4 text-sm text-muted-foreground md:-mt-4">{scope}</p>
            {p.share_pct === null ? (
              <Notice tone="warning" className="mb-4">{t("shareNotSet")}</Notice>
            ) : (
              <dl className="mb-5 grid grid-cols-2 gap-4 rounded-lg bg-surface p-4 text-sm md:grid-cols-4">
                {[
                  [t("profitToShare"), <Money key="v" paisa={n(p.net_profit_paisa)} />],
                  [t("depotRate"), `${p.share_pct}%`],
                  [t("depotPart"), <Money key="v" paisa={n(p.depot_share_paisa)} />],
                  [isDepot ? (shopName.get(chosen!) ?? "") : ctx.shop.name, <Money key="v" paisa={n(p.partner_share_paisa)} />],
                ].map(([label, value], k) => (
                  <div key={k} className="min-w-0"><dt className="text-muted-foreground wrap-break-word">{label}</dt><dd className="mt-0.5 font-display text-base font-medium">{value}</dd></div>
                ))}
              </dl>
            )}
            <Lines rows={lines} head={[t("line"), tc("amount")]} />
          </Section>
          <Section title={t("whatThisIs")}>
            <div className="flex flex-col gap-3 text-sm">
              <p>{t("shareIs")}</p>
              <p className="text-muted-foreground">{t("shareGoods")}</p>
              <p className="text-muted-foreground">{t("shareLoss")}</p>
              <p className="text-muted-foreground">{t("sameForBoth")}</p>
              {isDepot && <Button variant="outline" asChild className="self-start"><Link href={`/shops/${chosen}?tab=share`}>{t("setRate")}</Link></Button>}
            </div>
          </Section>
        </div>
      );
    }
  } else if (tab === "purchases") {
    type R = { period: string; source: string; docs: number; qty: number; amount_paisa: number };
    const rows = (await rpc<R[]>("report_purchases", { p_shop_id: shopId, ...args, p_group: group })) ?? [];
    body = (
      <div>
      <FilterBar pinned={<GroupFilter value={group} />} meta={tc("rows", { count: rows.length })} />
      <DataList sp={sp} printAll rows={rows} rowKey={(r) => `${r.period}-${r.source}`} empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.amount_paisa), 0)} /></span>}
        mobile={(r) => ({ title: periodLabel(r.period), subtitle: t(`source.${r.source}` as never), right: <Money paisa={n(r.amount_paisa)} />, rightSub: `${n(r.qty)}` })}
        columns={[
          { key: "p", header: t("period"), sort: (r) => r.period, className: "whitespace-nowrap", cell: (r) => periodLabel(r.period) },
          { key: "s", header: tc("details"), cell: (r) => t(`source.${r.source}` as never) },
          { key: "d", header: t("docs"), align: "right", cell: (r) => n(r.docs) },
          { key: "q", header: t("items"), align: "right", sort: (r) => n(r.qty), cell: (r) => n(r.qty) },
          { key: "a", header: tc("amount"), align: "right", sort: (r) => n(r.amount_paisa), cell: (r) => <Money paisa={n(r.amount_paisa)} /> },
        ]} />
      </div>
    );
  } else if (tab === "expenses") {
    type R = { category: string; count: number; amount_paisa: number };
    const rows = (await rpc<R[]>("report_expenses", { p_shop_id: shopId, ...args })) ?? [];
    body = (
      <DataList sp={sp} printAll rows={rows} rowKey={(r) => r.category} empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.amount_paisa), 0)} /></span>}
        mobile={(r) => ({ title: r.category, subtitle: String(n(r.count)), right: <Money paisa={n(r.amount_paisa)} /> })}
        columns={[
          { key: "c", header: t("category"), sort: (r) => r.category, cell: (r) => r.category },
          { key: "n", header: t("docs"), align: "right", sort: (r) => n(r.count), cell: (r) => n(r.count) },
          { key: "a", header: tc("amount"), align: "right", sort: (r) => n(r.amount_paisa), cell: (r) => <Money paisa={n(r.amount_paisa)} /> },
        ]} />
    );
  } else if (tab === "staff") {
    type S = { business_date: string; staff_id: string; staff_name: string; method: string; bills: number; amount_paisa: number };
    type H = { business_date: string; user_id: string; display_name: string; sessions: number; first_login: string; last_logout: string; minutes: number; open_session: boolean };
    const [sales, hours] = await Promise.all([
      rpc<S[]>("report_staff_sales", { p_shop_id: shopId, ...args }),
      rpc<H[]>("report_staff_hours", { p_shop_id: shopId, ...args }),
    ]);
    const view = pick(sp, "view", ["day", "hours"]) ?? "seller";
    const hoursText = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
    type Seller = { id: string; name: string; total: number; cash: number; wallet: number; bank: number; due: number; minutes: number };
    const sellers = new Map<string, Seller>();
    const seller = (id: string, name: string) => {
      const at = sellers.get(id) ?? { id, name, total: 0, cash: 0, wallet: 0, bank: 0, due: 0, minutes: 0 };
      sellers.set(id, at);
      return at;
    };
    for (const r of sales ?? []) {
      const at = seller(r.staff_id, r.staff_name);
      const amount = n(r.amount_paisa);
      at.total += amount;
      if (r.method === "cash") at.cash += amount;
      else if (["bkash", "nagad", "rocket"].includes(r.method)) at.wallet += amount;
      else if (r.method === "card_bank") at.bank += amount;
      else at.due += amount;
    }
    for (const r of hours ?? []) seller(r.user_id, r.display_name).minutes += n(r.minutes);
    const team = [...sellers.values()].sort((a, b) => b.total - a.total);
    csv = [["seller", "sales", "cash", "wallet", "card_bank", "due_voucher", "hours"], ...team.map((r): CsvCell[] => [
      r.name, toTakaInput(r.total), toTakaInput(r.cash), toTakaInput(r.wallet), toTakaInput(r.bank), toTakaInput(r.due), hoursText(r.minutes)])];
    const money = (key: "total" | "cash" | "wallet" | "bank" | "due", header: string) =>
      ({ key, header, align: "right" as const, sort: (r: Seller) => r[key], cell: (r: Seller) => <Money paisa={r[key]} /> });
    body = (
      <div>
        <TabFilter paramName="view" label={t("view")} value={view}
          options={[{ value: "seller", label: t("bySeller") }, { value: "day", label: t("byDay") }, { value: "hours", label: t("staffHours") }]} />
        {view === "seller" && (
          <DataList sp={sp} printAll rows={team} rowKey={(r) => r.id} empty={<EmptyState title={t("empty")} />}
            mobile={(r) => ({ title: r.name, subtitle: `${t("cash")} ${formatBDT(r.cash)} · ${t("recordedHours")} ${hoursText(r.minutes)}`, right: <Money paisa={r.total} /> })}
            columns={[
              { key: "name", header: t("seller"), sort: (r) => r.name, cell: (r) => r.name },
              money("total", t("sales")), money("cash", t("cash")), money("wallet", t("wallet")), money("bank", t("cardBank")), money("due", t("dueVoucher")),
              { key: "hours", header: t("recordedHours"), align: "right", sort: (r) => r.minutes, cell: (r) => hoursText(r.minutes) },
            ]} />
        )}
        {view === "day" && (
          <DataList sp={sp} printAll rows={sales ?? []} rowKey={(r) => `${r.business_date}-${r.staff_id}-${r.method}`} empty={<EmptyState title={t("empty")} />}
            mobile={(r) => ({ title: `${r.staff_name} · ${tc(`paymentMethod.${r.method}` as never)}`, subtitle: formatDate(r.business_date), right: <Money paisa={n(r.amount_paisa)} />, rightSub: t("billsCount", { count: n(r.bills) }) })}
            columns={[
              { key: "d", header: tc("date"), sort: (r) => r.business_date, className: "whitespace-nowrap", cell: (r) => formatDate(r.business_date) },
              { key: "s", header: t("seller"), sort: (r) => r.staff_name, cell: (r) => r.staff_name },
              { key: "m", header: tc("method"), sort: (r) => r.method, cell: (r) => tc(`paymentMethod.${r.method}` as never) },
              { key: "b", header: t("bills"), align: "right", sort: (r) => n(r.bills), cell: (r) => n(r.bills) },
              { key: "a", header: tc("amount"), align: "right", sort: (r) => n(r.amount_paisa), cell: (r) => <Money paisa={n(r.amount_paisa)} /> },
            ]} />
        )}
        {view === "hours" && (
          <DataList sp={sp} printAll rows={hours ?? []} rowKey={(r) => `${r.business_date}-${r.user_id}`} empty={<EmptyState title={t("empty")} />}
            mobile={(r) => ({ title: r.display_name, subtitle: formatDate(r.business_date), right: hoursText(n(r.minutes)), rightSub: r.open_session ? t("openSession") : undefined })}
            columns={[
              { key: "d", header: tc("date"), sort: (r) => r.business_date, className: "whitespace-nowrap", cell: (r) => formatDate(r.business_date) },
              { key: "n", header: tc("name"), sort: (r) => r.display_name, cell: (r) => r.display_name },
              { key: "f", header: t("firstLogin"), cell: (r) => formatDateTime(r.first_login) },
              { key: "l", header: t("lastSeen"), cell: (r) => (r.open_session ? <Badge variant="info">{t("openSession")}</Badge> : formatDateTime(r.last_logout)) },
              { key: "h", header: t("hours"), align: "right", sort: (r) => n(r.minutes), cell: (r) => hoursText(n(r.minutes)) },
            ]} />
        )}
      </div>
    );
  } else if (tab === "customers") {
    type R = { customer_id: string; name: string; phone: string; bills: number; sales_paisa: number; due_paisa: number };
    const rows = ((await rpc<R[]>("report_top_customers", { p_shop_id: shopId, ...args, p_limit: q ? 1000 : 50 })) ?? [])
      .filter((r) => !q || r.name.toLowerCase().includes(q) || (r.phone ?? "").includes(q));
    csv = [["name", "phone", "bills", "sales", "due"], ...rows.map((r): CsvCell[] => [r.name, r.phone, n(r.bills), toTakaInput(n(r.sales_paisa)), toTakaInput(n(r.due_paisa))])];
    body = (
      <div>
      <FilterBar search={t("searchCustomer")} meta={tc("rows", { count: rows.length })} />
      <DataList sp={sp} printAll rows={rows} rowKey={(r) => r.customer_id} href={isDepot ? undefined : (r) => `/customers/${r.customer_id}`} empty={<EmptyState title={q ? tc("noMatch") : t("empty")} />}
        mobile={(r) => ({ title: r.name, subtitle: r.phone, right: <Money paisa={n(r.sales_paisa)} />, rightSub: `${tc("due")} ${formatBDT(n(r.due_paisa))}` })}
        columns={[
          { key: "n", header: tc("name"), sort: (r) => r.name, cell: (r) => r.name },
          { key: "p", header: tc("phone"), cell: (r) => r.phone },
          { key: "b", header: t("bills"), align: "right", sort: (r) => n(r.bills), cell: (r) => n(r.bills) },
          { key: "s", header: t("sales"), align: "right", sort: (r) => n(r.sales_paisa), cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
          { key: "d", header: tc("due"), align: "right", sort: (r) => n(r.due_paisa), cell: (r) => <Money paisa={n(r.due_paisa)} /> },
        ]} />
      </div>
    );
  } else if (tab === "incentives") {
    type R = { product_id: string; product_name: string; qty: number; cost_paisa: number };
    const rows = (await rpc<R[]>("report_incentives", { p_shop_id: shopId, ...args })) ?? [];
    body = (
      <DataList sp={sp} printAll rows={rows} rowKey={(r) => r.product_id} empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.cost_paisa), 0)} /></span>}
        mobile={(r) => ({ title: r.product_name, subtitle: `${n(r.qty)}`, right: <Money paisa={n(r.cost_paisa)} /> })}
        columns={[
          { key: "n", header: tc("product"), sort: (r) => r.product_name, cell: (r) => r.product_name },
          { key: "q", header: tc("qty"), align: "right", sort: (r) => n(r.qty), cell: (r) => n(r.qty) },
          { key: "c", header: tc("cost"), align: "right", sort: (r) => n(r.cost_paisa), cell: (r) => <Money paisa={n(r.cost_paisa)} /> },
        ]} />
    );
  } else if (tab === "products") {
    type R = { product_id: string; product_name: string; sold_qty: number; sales_paisa: number; shops: number; stock_qty: number };
    const supabase = await db();
    const [moved, kinds, byCategory] = await Promise.all([
      rpc<R[]>("report_product_movement", { p_shop_id: shopId, ...args }),
      readAll<{ id: string; category_id: string | null }>((a, z) => supabase.from("products").select("id, category_id").order("id").range(a, z)),
      rpc<{ category_name: string | null; sales_paisa: number }[]>("report_category_sales", { p_shop_id: shopId, ...args }),
    ]);
    const kind = new Map(kinds.map((p) => [p.id, p.category_id]));
    const rows = (moved ?? [])
      .filter((r) => !q || r.product_name.toLowerCase().includes(q))
      .filter((r) => !category || (kind.get(r.product_id) ?? "none") === category);
    const sellers = (moved ?? []).filter((r) => n(r.sold_qty) > 0).sort((a, b) => n(b.sold_qty) - n(a.sold_qty));
    const best = sellers[0];
    const least = sellers.length > 1 ? sellers[sellers.length - 1] : undefined;
    const top = [...(byCategory ?? [])].sort((a, b) => n(b.sales_paisa) - n(a.sales_paisa))[0];
    const allSales = (byCategory ?? []).reduce((a, r) => a + n(r.sales_paisa), 0);
    csv = [["product", "sold", "sales", "stock_in_shops"], ...rows.map((r): CsvCell[] => [r.product_name, n(r.sold_qty), toTakaInput(n(r.sales_paisa)), n(r.stock_qty)])];
    const named = (name: string) => <span className="text-base leading-snug whitespace-normal wrap-break-word md:text-lg">{name}</span>;
    body = (
      <div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3 md:gap-4">
        <StatCard icon={BarChart3} label={t("sellsMost")} value={named(best?.product_name ?? "—")} hint={best ? t("soldCount", { count: n(best.sold_qty) }) : t("nothing")} />
        <StatCard icon={TrendingDown} label={t("sellsLeast")} value={named(least?.product_name ?? "—")} hint={least ? t("soldStock", { sold: n(least.sold_qty), stock: n(least.stock_qty) }) : t("nothing")} />
        <StatCard icon={LayoutGrid} label={t("topCategory")} value={named(top && allSales > 0 ? (top.category_name ?? tc("noCategory")) : "—")}
          hint={top && allSales > 0 ? t("shareOfSales", { amount: formatBDT(n(top.sales_paisa)), pct: `${Math.round((n(top.sales_paisa) / allSales) * 100)}%` }) : t("nothing")} />
      </div>
      <FilterBar search={t("searchProduct")} keys={["category"]} meta={tc("rows", { count: rows.length })}>
        {categories.length > 0 && (
          <SelectFilter label={tc("category")} paramName="category" value={category} allLabel={tc("allCategories")}
            options={[...categories.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: tc("noCategory") }]} />
        )}
      </FilterBar>
      <DataList sp={sp} printAll rows={rows} rowKey={(r) => r.product_id} empty={<EmptyState title={q || category ? tc("noMatch") : t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={rows.reduce((a, r) => a + n(r.sales_paisa), 0)} /></span>}
        mobile={(r) => ({ title: r.product_name, subtitle: `${t("stockInShops")} ${n(r.stock_qty)}`, right: `${n(r.sold_qty)}`, rightSub: <Money paisa={n(r.sales_paisa)} /> })}
        columns={[
          { key: "n", header: tc("product"), sort: (r) => r.product_name, cell: (r) => <span className="flex items-center gap-2">{r.product_name}{n(r.sold_qty) === 0 && n(r.stock_qty) > 0 && <Badge variant="warning">{t("slow")}</Badge>}</span> },
          { key: "q", header: t("sold"), align: "right", sort: (r) => n(r.sold_qty), cell: (r) => n(r.sold_qty) },
          { key: "s", header: t("sales"), align: "right", sort: (r) => n(r.sales_paisa), cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
          ...(isDepot ? [{ key: "sh", header: t("inShops"), align: "right" as const, sort: (r: R) => n(r.shops), cell: (r: R) => n(r.shops) }] : []),
          { key: "st", header: t("stockInShops"), align: "right", sort: (r) => n(r.stock_qty), cell: (r) => n(r.stock_qty) },
        ]} />
      </div>
    );
  } else if (tab === "categories") {
    type R = { category_id: string | null; category_name: string | null; products: number; sold_qty: number; sales_paisa: number };
    const rows = (await rpc<R[]>("report_category_sales", { p_shop_id: shopId, ...args })) ?? [];
    const total = rows.reduce((a, r) => a + n(r.sales_paisa), 0);
    const share = (r: R) => (total > 0 ? `${((n(r.sales_paisa) / total) * 100).toFixed(1)}%` : "—");
    const name = (r: R) => r.category_name ?? tc("noCategory");
    body = (
      // Each category opens its products, for the same shop and period.
      <DataList sp={sp} printAll rows={rows} rowKey={(r) => r.category_id ?? "none"} empty={<EmptyState title={t("empty")} />}
        href={(r) => `/reports?${new URLSearchParams({ tab: "products", category: r.category_id ?? "none", from, to, ...(isDepot && shopId ? { shop: shopId } : {}) }).toString()}`}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={total} /></span>}
        mobile={(r) => ({ title: name(r), subtitle: `${t("categoryProducts", { count: n(r.products) })} · ${tc("pieces", { count: n(r.sold_qty) })}`, right: <Money paisa={n(r.sales_paisa)} />, rightSub: share(r) })}
        columns={[
          { key: "c", header: tc("category"), sort: name, cell: name },
          { key: "p", header: tc("products"), align: "right", cell: (r) => n(r.products) },
          { key: "q", header: t("sold"), align: "right", sort: (r) => n(r.sold_qty), cell: (r) => n(r.sold_qty) },
          { key: "s", header: t("sales"), align: "right", sort: (r) => n(r.sales_paisa), cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
          { key: "sh", header: t("share"), align: "right", cell: share },
        ]} />
    );
  }

  const file = `report-${tab}-${from}-${to}.csv`;
  return (
    <>
      <PageHeader
        title={t("title")}
        // Ageing is always as of today, so a period range would be misleading there.
        description={tab === "dues" ? td("description") : tc("rangeDates", { from: formatDate(from), to: formatDate(to) })}
        actions={
          <>
            {isDepot && tab !== "dues" && tab !== "depot" && (
              <ShopFilter shops={tab === "share" ? shops.filter((s) => s.type === "partnership") : shops} value={shopId} plain />
            )}
            {tab !== "dues" && <PeriodFilter from={from} to={to} plain />}
            {csv ? <PrintExportMenu filename={file} rows={csv} /> : <PrintButton />}
          </>
        }
      />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between print:hidden">
        <TabFilter value={tab} label={t("title")} className="mb-0" options={main.map((v) => ({ value: v, label: t(`tabs.${v}` as never) }))} />
        <SelectFilter label={t("more")} paramName="tab" value={more.includes(tab) ? tab : null} allLabel={t("moreNone")}
          options={more.map((v) => ({ value: v, label: t(`tabs.${v}` as never) }))} />
      </div>
      {body}
    </>
  );
}

/** A statement read from the top down; the lines that count are set apart. */
function Lines({ rows, head }: { rows: { label: string; v: number; strong?: boolean }[]; head: [string, string] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="bg-surface text-muted-foreground">
          <th scope="col" className="rounded-l-lg px-4 py-3 text-left font-display font-medium">{head[0]}</th>
          <th scope="col" className="rounded-r-lg px-4 py-3 text-right font-display font-medium">{head[1]}</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((r) => (
          <tr key={r.label} className={r.strong ? "font-display text-base font-medium" : undefined}>
            <td className="px-4 py-3">{r.label}</td>
            <td className="money px-4 py-3 text-right whitespace-nowrap"><Money paisa={r.v} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
