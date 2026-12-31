import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle, Banknote, BarChart3, BookOpen, Boxes, CalendarClock, ClipboardCheck, FileText, HandCoins, Inbox, Package, PackageX, ShoppingCart, TrendingDown, Truck, Undo2, Users, Wallet,
} from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getCategories, getCompanies, getRule, getUnits, rpc } from "@/lib/data";
import { formatBDT, formatBDTCompact } from "@/lib/money";
import { addDaysToDate, addMonthsToDate, formatDate, formatMonth, hourDhaka, todayDhaka } from "@/lib/dates";
import { param, periodFromParams, previousPeriod, type SearchParams } from "@/lib/params";
import { statusOf } from "@/lib/shop-status";
import type { AppContext, Shop } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { Section, Toolbar } from "@/components/app/card-section";
import { StatCard, type Delta } from "@/components/app/stat-card";
import { NeedsAttention, type Attention } from "@/components/app/needs-attention";
import { niceMax } from "@/components/app/trend-bars";
import { SalesChart, type ChartPoint } from "@/components/app/sales-chart";
import { RankBars } from "@/components/app/rank-bars";
import { SplitBar } from "@/components/app/split-bar";
import { DataList } from "@/components/app/data-list";
import type { AgeingRow } from "@/components/app/dues-ageing";
import { StatusBadge } from "@/components/app/status-badge";
import { Money } from "@/components/app/money";
import { PeriodFilter, ShopFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NewShopButton, RecordPaymentButton } from "../shops/shop-forms";
import { ProductFormButton } from "../products/product-form";
import { ExpenseButton } from "../expenses/expense-form";

/** public.dashboard_sales: everything drawn from the counter's sales, in one read. */
type Summary = {
  totals: { sales_paisa: number; gross_profit_paisa: number; bills: number };
  by_period: { period: string; sales_paisa: number }[];
  by_shop: { shop_id: string; sales_paisa: number; bills: number }[];
  top_products: { product_id: string; name: string; qty: number; sales_paisa: number }[];
  by_method: { method: string; amount_paisa: number }[];
};
type Pay = Summary["by_method"][number];
type ShopDue = { shop_id: string; shop_name: string; shop_type: string; due_paisa: number };
type RecentInvoice = { id: string; invoice_no: number; status: string; total_paisa: number; created_at: string; shops: { name: string } | null };
type LowStock = { product_id: string; name: string; saleable_qty: number; reorder_level: number };
type Expiring = { shop_id: string; name: string; expires_at: string; status: string };

/** Counter takings by method, in a fixed order so each method keeps its colour whatever the period holds. */
const METHODS = ["cash", "bkash", "nagad", "rocket", "card_bank"] as const;
/** Past two months of days a bar per day is too thin to point at; months instead. */
const DAILY_LIMIT = 62;

const n = (v: unknown) => Number(v ?? 0);
const total = <T,>(rows: T[] | null, key: keyof T) => (rows ?? []).reduce((a, r) => a + n(r[key]), 0);

/** No base period means no honest percentage, so the card simply goes without one. */
function change(now: number, before: number, goodWhen: "up" | "down" = "up"): Delta | undefined {
  if (!before) return undefined;
  return { pct: ((now - before) / before) * 100, goodWhen };
}

/**
 * One bar per day (or month) of the period, empty ones included. Charting only
 * the days that have rows would draw a quiet week as wide as a busy one.
 */
function chartPoints(rows: Summary["by_period"] | undefined, from: string, to: string, byMonth: boolean): ChartPoint[] {
  const by = new Map<string, number>();
  for (const r of rows ?? []) by.set(r.period, (by.get(r.period) ?? 0) + n(r.sales_paisa));
  const out: ChartPoint[] = [];
  if (byMonth) {
    for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonthsToDate(`${m}-01`, 1).slice(0, 7)) {
      const v = by.get(m) ?? 0;
      out.push({ key: m, label: formatMonth(m), amount: formatBDT(v), value: v });
    }
  } else {
    for (let d = from; d <= to; d = addDaysToDate(d, 1)) {
      const v = by.get(d) ?? 0;
      out.push({ key: d, label: formatDate(d), amount: formatBDT(v), value: v });
    }
  }
  return out;
}

function axis(points: ChartPoint[], lastLabel: string) {
  if (points.length < 2) return points.map((p) => p.label);
  const mid = points[Math.floor((points.length - 1) / 2)];
  return [points[0]!.label, mid!.label, lastLabel];
}

async function greeting(name: string) {
  const t = await getTranslations("dashboard");
  const h = hourDhaka();
  if (h < 12) return t("greetingMorning", { name });
  if (h < 17) return t("greetingAfternoon", { name });
  return t("greetingEvening", { name });
}

function query(values: Record<string, string | null | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v) q.set(k, v);
  return q.toString();
}

/** The row of figures the dashboard is about, as one named region. */
async function KeyFigures({ children }: { children: ReactNode }) {
  const t = await getTranslations("dashboard");
  return (
    <section aria-labelledby="key-figures-title" className="mb-4">
      <h2 id="key-figures-title" className="sr-only">{t("keyFigures")}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">{children}</div>
    </section>
  );
}

/** The day's common jobs, one tap away. Dialogs open in place; the rest are links. */
async function QuickActions({ children }: { children: ReactNode }) {
  const t = await getTranslations("dashboard");
  return (
    <section aria-labelledby="quick-actions-title" className="mb-4">
      <h2 id="quick-actions-title" className="sr-only">{t("quickActions")}</h2>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [&>*]:shrink-0">{children}</div>
    </section>
  );
}

function LowStockList({ rows, title, empty, reorderAt }: { rows: LowStock[]; title: string; empty: string; reorderAt: (level: number) => string }) {
  return (
    <Section title={title} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{empty}</p>
      ) : (
        <ul className="divide-y">
          {rows.slice(0, 6).map((r) => (
            <li key={r.product_id}>
              <Link href={`/stock/${r.product_id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface md:px-6">
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium wrap-break-word">{r.name}</span>
                  <span className="text-xs text-muted-foreground">{reorderAt(r.reorder_level)}</span>
                </span>
                <span className={`money text-sm font-semibold ${r.saleable_qty <= 0 ? "text-danger-text" : "text-warning-text"}`}>{r.saleable_qty}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

async function PaymentMix({ pays, shares }: { pays: Pay[] | null; shares?: boolean }) {
  const t = await getTranslations("dashboard");
  const tc = await getTranslations("common");
  const amount = (m: string) => (pays ?? []).filter((p) => p.method === m).reduce((a, p) => a + n(p.amount_paisa), 0);
  const taken = METHODS.reduce((a, m) => a + amount(m), 0);
  const due = amount("due");
  const slices = METHODS.map((m) => ({ key: m, label: tc(`paymentMethod.${m}`), value: amount(m), amount: <Money paisa={amount(m)} /> }));
  return (
    <SplitBar
      id="payment-methods"
      title={t("paymentMethods")}
      description={t("paymentHint")}
      total={formatBDT(taken)}
      slices={slices}
      shares={slices.map((s) => (shares !== false && taken > 0 ? `${Math.round((s.value / taken) * 100)}%` : ""))}
      footer={due > 0 ? t("putOnDue", { amount: formatBDT(due) }) : taken === 0 ? t("noPayments") : undefined}
    />
  );
}

async function DepotDashboard({ ctx, sp }: { ctx: AppContext; sp: Record<string, string | string[] | undefined> }) {
  const t = await getTranslations("dashboard");
  const td = await getTranslations("dues");
  const ta = await getTranslations("attention");
  const tc = await getTranslations("common");
  const supabase = await db();
  const { from, to } = periodFromParams(sp, "last30");
  const prev = previousPeriod(from, to);
  const byMonth = prev.days > DAILY_LIMIT;

  const { data: shopRows } = await supabase.from("shops").select("*").neq("type", "depot").order("name");
  const shops = (shopRows ?? []) as Shop[];
  const requested = param(sp, "shop");
  const shop = shops.some((s) => s.id === requested) ? requested! : null;

  const [overview, before, now, then, dues, ageing, expiring, lowStock, bills, reorder, { data: invoices }, companies, categories, units] =
    await Promise.all([
      rpc<Record<string, number>>("depot_overview", { p_from: from, p_to: to }),
      rpc<Record<string, number>>("depot_overview", { p_from: prev.from, p_to: prev.to }),
      rpc<Summary>("dashboard_sales", { p_shop_id: shop, p_from: from, p_to: to, p_group: byMonth ? "month" : "day" }),
      rpc<Summary>("dashboard_sales", { p_shop_id: shop, p_from: prev.from, p_to: prev.to, p_group: "year" }),
      rpc<ShopDue[]>("shop_dues"),
      rpc<AgeingRow[]>("shop_dues_ageing", { p_shop_id: null }),
      rpc<Expiring[]>("expiring_shops"),
      rpc<LowStock[]>("low_stock", { p_shop_id: ctx.shop.id }),
      rpc<{ purchase_id: string }[]>("supplier_bills_due", { p_shop_id: ctx.shop.id, p_days: 7 }),
      getRule<number>("default_reorder_level"),
      supabase
        .from("depot_invoices")
        .select("id, invoice_no, status, total_paisa, created_at, shops!depot_invoices_shop_id_fkey(name)")
        .order("created_at", { ascending: false })
        .limit(5),
      getCompanies(),
      getCategories(),
      getUnits(),
    ]);

  const period = query({ from, to });
  const scoped = query({ from, to, shop });
  const points = chartPoints(now?.by_period, from, to, byMonth);
  const shopSales = n(now?.totals.sales_paisa);
  const shopProfit = n(now?.totals.gross_profit_paisa);
  // G1: a total due says nothing about whether it is collectable. The money that
  // has sat over 60 days is what the depot has to chase.
  const overSixty = (ageing ?? []).reduce((a, r) => a + n(r.d61_90_paisa) + n(r.over_90_paisa), 0);
  const expiringShops = expiring ?? [];
  const lows = lowStock ?? [];
  const shortages = n(overview?.open_shortages);
  const returns = n(overview?.pending_returns);
  const billsDue = (bills ?? []).length;
  const reported = new Map(expiringShops.map((e) => [e.shop_id, e.status]));
  const byId = new Map(shops.map((s) => [s.id, s]));
  const sold = new Map((now?.by_shop ?? []).map((r) => [r.shop_id, r]));
  // Every shop, busiest first; the ones that sold nothing still owe and still renew.
  const glance = (dues ?? [])
    .filter((d) => byId.has(d.shop_id))
    .map((d) => ({ ...d, sales_paisa: n(sold.get(d.shop_id)?.sales_paisa), bills: n(sold.get(d.shop_id)?.bills) }))
    .sort((a, b) => b.sales_paisa - a.sales_paisa || a.shop_name.localeCompare(b.shop_name))
    // The busiest eight; the rest are a tap away on Shops.
    .slice(0, 8);

  const alerts: Attention[] = [];
  const passed: string[] = [];
  const add = (on: boolean, item: Attention, ok: string) => (on ? alerts.push(item) : passed.push(ok));
  add(overSixty > 0, { key: "dues", tone: "danger", icon: TrendingDown, href: "/reports?tab=dues", title: ta("overdueDues.title", { amount: formatBDT(overSixty) }), body: ta("overdueDues.body") }, ta("overdueDuesOk"));
  add(shortages > 0, { key: "short", tone: "warning", icon: AlertTriangle, href: "/damaged?tab=shortages", title: ta("shortages.title", { count: shortages }), body: ta("shortages.body") }, ta("shortagesOk"));
  add(returns > 0, { key: "ret", tone: "warning", icon: Undo2, href: "/returns", title: ta("returns.title", { count: returns }), body: ta("returns.body") }, ta("returnsOk"));
  add(billsDue > 0, { key: "bills", tone: "warning", icon: Truck, href: "/suppliers?tab=bills", title: ta("supplierBills.title", { count: billsDue }), body: ta("supplierBills.body") }, ta("supplierBillsOk"));
  add(expiringShops.length > 0, { key: "exp", tone: "info", icon: CalendarClock, href: "/shops", title: ta("expiring.title", { count: expiringShops.length }), body: ta("expiring.body") }, ta("expiringOk"));
  add(lows.length > 0, { key: "low", tone: "warning", icon: PackageX, href: "/stock", title: ta("lowStock.title", { count: lows.length }), body: ta("lowStock.body") }, ta("lowStockOk"));

  return (
    <>
      <PageHeader title={await greeting(ctx.displayName)} description={t("subtitle", { shop: ctx.shop.name, date: formatDate(todayDhaka()) })} />

      <QuickActions>
        <Button asChild><Link href="/invoices/new"><FileText /> {t("newInvoice")}</Link></Button>
        <Button variant="outline" asChild><Link href="/purchases/new"><ShoppingCart /> {t("newPurchase")}</Link></Button>
        <ProductFormButton ownerShopId={ctx.shop.id} defaultReorder={Number(reorder ?? 100)} variant="outline"
          companies={companies} categories={categories} units={units} />
        <NewShopButton variant="outline" />
        <Button variant="outline" asChild><Link href="/accounting/day-book"><BookOpen /> {t("dayBook")}</Link></Button>
      </QuickActions>

      <Toolbar>
        <PeriodFilter from={from} to={to} />
        <ShopFilter shops={shops.map((s) => ({ id: s.id, name: s.name }))} value={shop} />
      </Toolbar>

      <KeyFigures>
        <StatCard href={`/reports?tab=depot&${period}`} icon={Truck} label={t("salesToShops")} value={formatBDTCompact(n(overview?.received_sales_paisa))}
          delta={change(n(overview?.received_sales_paisa), n(before?.received_sales_paisa))} hint={t("vsBefore", { amount: formatBDTCompact(n(before?.received_sales_paisa)) })} />
        <StatCard href={`/accounting/day-book?${period}`} icon={HandCoins} label={t("collected")} value={formatBDTCompact(n(overview?.payments_paisa))}
          delta={change(n(overview?.payments_paisa), n(before?.payments_paisa))} hint={t("vsBefore", { amount: formatBDTCompact(n(before?.payments_paisa)) })} />
        <StatCard href={`/reports?tab=sales&${scoped}`} icon={ShoppingCart} label={t("shopSales")} value={formatBDTCompact(shopSales)}
          delta={change(shopSales, n(then?.totals.sales_paisa))} hint={t("bills", { count: n(now?.totals.bills) })} />
        <StatCard href={`/reports?tab=pnl&${scoped}`} icon={BarChart3} label={t("grossProfit")} value={formatBDTCompact(shopProfit)}
          delta={change(shopProfit, n(then?.totals.gross_profit_paisa))}
          hint={shopSales > 0 ? t("marginHint", { pct: Math.round((shopProfit / shopSales) * 100) }) : undefined} />
        <StatCard href="/reports?tab=dues" icon={Wallet} label={t("dueFromShops")} value={formatBDTCompact(n(overview?.dues_paisa))}
          tone={overSixty > 0 ? "danger" : undefined} hint={overSixty > 0 ? td("overSixty", { amount: formatBDTCompact(overSixty) }) : t("dueNow")} />
        <StatCard href="/stock" icon={Boxes} label={t("stockValue")} value={formatBDTCompact(n(overview?.stock_value_paisa))} />
      </KeyFigures>

      <div className="grid gap-4 lg:grid-cols-3">
        <SalesChart
          id="sales-chart"
          className="lg:col-span-2"
          title={byMonth ? t("salesByMonth") : t("salesByDay")}
          total={<span className="money text-sm font-semibold">{formatBDT(shopSales)}</span>}
          hint={t("chartHint")}
          points={points}
          topLabel={formatBDTCompact(niceMax(Math.max(...points.map((p) => p.value), 1)))}
          axisLabels={axis(points, to === todayDhaka() && !byMonth ? t("today") : points.at(-1)?.label ?? "")}
          empty={t("chartEmpty")}
          columns={[byMonth ? t("colMonth") : t("colDay"), t("sales")]}
        />
        <NeedsAttention items={alerts} passed={passed} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <RankBars
          id="sales-by-shop"
          title={t("salesByShop")}
          description={t("salesByShopHint")}
          empty={t("chartEmpty")}
          rows={glance.filter((r) => n(r.sales_paisa) > 0).map((r) => ({
            key: r.shop_id,
            label: r.shop_name,
            sub: `${tc(`shopType.${r.shop_type}` as "shopType.partnership")} · ${t("bills", { count: n(r.bills) })}`,
            value: n(r.sales_paisa),
            amount: formatBDTCompact(n(r.sales_paisa)),
            href: `/shops/${r.shop_id}`,
          }))}
        />
        <PaymentMix pays={now?.by_method ?? null} />
        <RankBars
          id="top-products"
          title={t("topProducts")}
          empty={t("chartEmpty")}
          actions={<Button variant="ghost" size="sm" asChild><Link href={`/reports?tab=products&${scoped}`}>{t("seeAll")}</Link></Button>}
          rows={(now?.top_products ?? []).map((p) => ({
            key: p.product_id,
            label: p.name,
            sub: t("soldQty", { count: n(p.qty) }),
            value: n(p.sales_paisa),
            amount: formatBDTCompact(n(p.sales_paisa)),
            href: `/stock/${p.product_id}`,
          }))}
        />
      </div>

      <section aria-labelledby="shops-glance-title" className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="shops-glance-title" className="text-section-title">{t("shopsAtGlance")}</h2>
          <Button variant="ghost" size="sm" asChild><Link href="/shops">{t("seeAll")}</Link></Button>
        </div>
        <DataList
          rows={glance}
          rowKey={(r) => r.shop_id}
          empty={<p className="card-surface px-4 py-6 text-sm text-muted-foreground md:px-6">{t("noShops")}</p>}
          columns={[
            { key: "shop", header: t("colShop"), cell: (r) => <Link href={`/shops/${r.shop_id}`} className="font-medium hover:underline">{r.shop_name}</Link> },
            { key: "type", header: t("colType"), cell: (r) => {
              const st = statusOf(byId.get(r.shop_id), reported);
              return (
                <span className="flex flex-wrap gap-1.5">
                  <Badge variant="muted">{tc(`shopType.${r.shop_type}` as "shopType.partnership")}</Badge>
                  {st && st !== "active" && <StatusBadge status={st} />}
                </span>
              );
            } },
            { key: "sales", header: t("colSales"), align: "right", cell: (r) => <Money paisa={n(r.sales_paisa)} /> },
            { key: "bills", header: t("colBills"), align: "right", cell: (r) => <span className="tabular-nums">{n(r.bills)}</span> },
            { key: "due", header: t("colDue"), align: "right", cell: (r) => <Money paisa={n(r.due_paisa)} className={n(r.due_paisa) > 0 ? "font-semibold" : undefined} /> },
            { key: "act", header: "", align: "right", cell: (r) => byId.get(r.shop_id) && <RecordPaymentButton shop={byId.get(r.shop_id)!} variant="outline" size="sm" /> },
          ]}
          mobile={(r) => ({
            title: <Link href={`/shops/${r.shop_id}`} className="font-medium">{r.shop_name}</Link>,
            subtitle: `${tc(`shopType.${r.shop_type}` as "shopType.partnership")} · ${t("bills", { count: n(r.bills) })}`,
            right: <Money paisa={n(r.due_paisa)} />,
            rightSub: byId.get(r.shop_id) && <RecordPaymentButton shop={byId.get(r.shop_id)!} variant="outline" size="sm" />,
          })}
        />
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Section title={t("expiring")} bodyClassName="p-0">
          {expiringShops.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("expiringEmpty")}</p>
          ) : (
            <ul className="divide-y">
              {expiringShops.map((s) => (
                <li key={s.shop_id}>
                  <Link href={`/shops/${s.shop_id}?tab=subscription`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface md:px-6">
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">{s.name}</span>
                      <span className="text-xs text-muted-foreground">{t("expiresOn", { date: formatDate(s.expires_at) })}</span>
                    </span>
                    <StatusBadge status={s.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={t("recentInvoices")} bodyClassName="p-0"
          actions={<Button variant="ghost" size="sm" asChild><Link href="/invoices">{t("seeAll")}</Link></Button>}>
          <ul className="divide-y">
            {((invoices ?? []) as unknown as RecentInvoice[]).map((i) => (
              <li key={i.id}>
                <Link href={`/invoices/${i.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface md:px-6">
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium wrap-break-word">{i.shops?.name}</span>
                    <span className="text-xs text-muted-foreground">#{i.invoice_no} · {formatDate(i.created_at)}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Money paisa={i.total_paisa} className="text-sm font-semibold" />
                    <StatusBadge status={i.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
        <LowStockList rows={lows} title={t("lowStock")} empty={t("lowStockEmpty")} reorderAt={(level) => t("reorderAt", { level })} />
      </div>
    </>
  );
}

async function ShopDashboard({ ctx, sp }: { ctx: AppContext; sp: Record<string, string | string[] | undefined> }) {
  const t = await getTranslations("dashboard");
  const ta = await getTranslations("attention");
  const supabase = await db();
  const { from, to } = periodFromParams(sp, "last30");
  const prev = previousPeriod(from, to);
  const byMonth = prev.days > DAILY_LIMIT;
  const shopId = ctx.shop.id;

  const [now, then, lowStock, expensesNow, expensesBefore, { data: dues }, { data: ledger }, { data: incoming }, { data: opening }] =
    await Promise.all([
      rpc<Summary>("dashboard_sales", { p_shop_id: shopId, p_from: from, p_to: to, p_group: byMonth ? "month" : "day" }),
      rpc<Summary>("dashboard_sales", { p_shop_id: shopId, p_from: prev.from, p_to: prev.to, p_group: "year" }),
      rpc<LowStock[]>("low_stock", { p_shop_id: shopId }),
      rpc<{ amount_paisa: number }[]>("report_expenses", { p_shop_id: shopId, p_from: from, p_to: to }),
      rpc<{ amount_paisa: number }[]>("report_expenses", { p_shop_id: shopId, p_from: prev.from, p_to: prev.to }),
      supabase.rpc("customer_dues", { p_shop_id: shopId }),
      supabase.from("shop_ledger_entries").select("amount_paisa").eq("shop_id", shopId),
      supabase.from("depot_invoices").select("id, invoice_no, total_paisa, created_at").eq("shop_id", shopId).eq("status", "sent").order("created_at"),
      supabase.from("shops").select("needs_opening, opening_signed_at").eq("id", shopId).maybeSingle(),
    ]);

  const period = query({ from, to });
  const points = chartPoints(now?.by_period, from, to, byMonth);
  const sales = n(now?.totals.sales_paisa);
  const profit = n(now?.totals.gross_profit_paisa);
  const spent = total(expensesNow, "amount_paisa");
  const customerDue = ((dues ?? []) as { due_paisa: number }[]).reduce((a, r) => a + Math.max(0, n(r.due_paisa)), 0);
  const depotDue = ((ledger ?? []) as { amount_paisa: number }[]).reduce((a, r) => a + n(r.amount_paisa), 0);
  const waiting = (incoming ?? []) as { id: string; invoice_no: number; total_paisa: number; created_at: string }[];
  const lows = lowStock ?? [];

  const alerts: Attention[] = [];
  const passed: string[] = [];
  const add = (on: boolean, item: Attention, ok: string) => (on ? alerts.push(item) : passed.push(ok));
  if (opening?.needs_opening && ctx.role === "shop_admin") {
    add(!opening.opening_signed_at, { key: "opening", tone: "danger", icon: ClipboardCheck, href: "/opening", title: ta("opening.title"), body: ta("opening.body") }, ta("openingOk"));
  }
  add(waiting.length > 0, { key: "in", tone: "warning", icon: Inbox, href: "/invoices", title: ta("incoming.title", { count: waiting.length }), body: ta("incoming.body") }, ta("incomingOk"));
  add(depotDue > 0, { key: "depot", tone: "warning", icon: TrendingDown, href: "/ledger", title: ta("depotDue.title", { amount: formatBDT(depotDue) }), body: ta("depotDue.body") }, ta("depotDueOk"));
  add(lows.length > 0, { key: "low", tone: lows.some((r) => r.saleable_qty <= 0) ? "danger" : "warning", icon: PackageX, href: "/stock", title: ta("lowStock.title", { count: lows.length }), body: ta("lowStock.body") }, ta("lowStockOk"));

  return (
    <>
      <PageHeader title={await greeting(ctx.displayName)} description={t("subtitle", { shop: ctx.shop.name, date: formatDate(todayDhaka()) })} />

      <QuickActions>
        <Button asChild><Link href="/sell"><ShoppingCart /> {t("sell")}</Link></Button>
        <ExpenseButton shopId={shopId} variant="outline" />
        <Button variant="outline" asChild><Link href="/customers"><Users /> {t("customers")}</Link></Button>
        <Button variant="outline" asChild><Link href="/accounting/day-book"><BookOpen /> {t("dayBook")}</Link></Button>
      </QuickActions>

      <Toolbar>
        <PeriodFilter from={from} to={to} />
      </Toolbar>

      <KeyFigures>
        <StatCard href={`/reports?tab=sales&${period}`} icon={ShoppingCart} label={t("sales")} value={formatBDTCompact(sales)}
          delta={change(sales, n(then?.totals.sales_paisa))} hint={t("bills", { count: n(now?.totals.bills) })} />
        <StatCard href={`/reports?tab=pnl&${period}`} icon={BarChart3} label={t("grossProfit")} value={formatBDTCompact(profit)}
          delta={change(profit, n(then?.totals.gross_profit_paisa))}
          hint={sales > 0 ? t("marginHint", { pct: Math.round((profit / sales) * 100) }) : undefined} />
        <StatCard href={`/expenses?${period}`} icon={Banknote} label={t("expenses")} value={formatBDTCompact(spent)}
          delta={change(spent, total(expensesBefore, "amount_paisa"), "down")} />
        <StatCard href="/customers?view=due" icon={Users} label={t("customerDues")} value={formatBDTCompact(customerDue)} hint={t("dueNow")} />
        <StatCard href="/ledger" icon={Wallet} label={t("dueToDepot")} value={formatBDTCompact(depotDue)} tone={depotDue > 0 ? "warning" : undefined} hint={t("dueNow")} />
        <StatCard href="/stock" icon={Package} label={t("lowStockCount")} value={String(lows.length)} tone={lows.some((r) => r.saleable_qty <= 0) ? "danger" : lows.length ? "warning" : undefined} />
      </KeyFigures>

      <div className="grid gap-4 lg:grid-cols-3">
        <SalesChart
          id="sales-chart"
          className="lg:col-span-2"
          title={byMonth ? t("salesByMonth") : t("salesByDay")}
          total={<span className="money text-sm font-semibold">{formatBDT(sales)}</span>}
          hint={t("chartHint")}
          points={points}
          topLabel={formatBDTCompact(niceMax(Math.max(...points.map((p) => p.value), 1)))}
          axisLabels={axis(points, to === todayDhaka() && !byMonth ? t("today") : points.at(-1)?.label ?? "")}
          empty={t("chartEmpty")}
          columns={[byMonth ? t("colMonth") : t("colDay"), t("sales")]}
        />
        <NeedsAttention items={alerts} passed={passed} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <PaymentMix pays={now?.by_method ?? null} />
        <RankBars
          id="top-products"
          title={t("topProducts")}
          empty={t("chartEmpty")}
          actions={<Button variant="ghost" size="sm" asChild><Link href={`/reports?tab=products&${period}`}>{t("seeAll")}</Link></Button>}
          rows={(now?.top_products ?? []).map((p) => ({
            key: p.product_id,
            label: p.name,
            sub: t("soldQty", { count: n(p.qty) }),
            value: n(p.sales_paisa),
            amount: formatBDTCompact(n(p.sales_paisa)),
            href: `/stock/${p.product_id}`,
          }))}
        />
        <Section title={t("incoming")} bodyClassName="p-0">
          {waiting.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("incomingEmpty")}</p>
          ) : (
            <ul className="divide-y">
              {waiting.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-6">
                  <span className="flex flex-col">
                    <span className="text-sm font-medium">#{i.invoice_no}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(i.created_at)} · <Money paisa={i.total_paisa} /></span>
                  </span>
                  <Button size="sm" asChild><Link href={`/invoices/${i.id}`}>{t("receive")}</Link></Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <LowStockList rows={lows} title={t("lowStock")} empty={t("lowStockEmpty")} reorderAt={(level) => t("reorderAt", { level })} />
      </div>
    </>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const sp = await searchParams;
  return ctx.role === "depot_admin" ? <DepotDashboard ctx={ctx} sp={sp} /> : <ShopDashboard ctx={ctx} sp={sp} />;
}
