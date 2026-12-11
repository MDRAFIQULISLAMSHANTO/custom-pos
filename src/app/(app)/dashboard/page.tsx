import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle, CalendarClock, FileText, Inbox, PackageX, ShoppingCart, TrendingDown,
  Truck, Undo2,
} from "lucide-react";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { formatBDT, formatBDTCompact } from "@/lib/money";
import { addDaysToDate, formatDate, hourDhaka, todayDhaka } from "@/lib/dates";
import { periodFromParams, presetRange } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { type Delta } from "@/components/app/stat-card";
import { NeedsAttention, type Attention } from "@/components/app/needs-attention";
import { HeroTrend } from "@/components/app/hero-trend";
import { niceMax } from "@/components/app/trend-bars";
import type { AgeingRow } from "@/components/app/dues-ageing";
import { Section } from "@/components/app/card-section";
import { StatusBadge } from "@/components/app/status-badge";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import type { AppContext } from "@/lib/types";

type RecentInvoice = { id: string; invoice_no: number; status: string; total_paisa: number; created_at: string; shops: { name: string } | null };
type LowStock = { product_id: string; name: string; barcode: string | null; saleable_qty: number; reorder_level: number };

type DayRow = { period: string; sales_paisa: number };

/**
 * One bar per calendar day, zero days included. Charting only the days that
 * have rows would compress a quiet week into the same width as a busy one, so
 * the shape of the month would be a lie.
 */
function dailyBars(rows: DayRow[] | null, from: string, to: string) {
  const by = new Map<string, number>();
  for (const r of rows ?? []) by.set(r.period, (by.get(r.period) ?? 0) + Number(r.sales_paisa ?? 0));
  const out: { key: string; value: number }[] = [];
  for (let d = from; d <= to; d = addDaysToDate(d, 1)) out.push({ key: d, value: by.get(d) ?? 0 });
  return out;
}

/** No base period means no honest percentage, so the card simply goes without one. */
function change(now: number, before: number, goodWhen: "up" | "down" = "up"): Delta | undefined {
  if (!before) return undefined;
  return { pct: ((now - before) / before) * 100, goodWhen };
}

async function greeting(name: string) {
  const t = await getTranslations("dashboard");
  const h = hourDhaka();
  if (h < 12) return t("greetingMorning", { name });
  if (h < 17) return t("greetingAfternoon", { name });
  return t("greetingEvening", { name });
}

function LowStockList({ rows, title, empty, reorderAt }: { rows: LowStock[]; title: string; empty: string; reorderAt: (level: number) => string }) {
  return (
    <Section title={title} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground md:px-5">{empty}</p>
      ) : (
        <ul className="divide-y">
          {rows.slice(0, 8).map((r) => (
            <li key={r.product_id} className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-5">
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{r.name}</span>
                <span className="text-xs text-muted-foreground">{reorderAt(r.reorder_level)}</span>
              </div>
              <span className={`money text-sm font-semibold ${r.saleable_qty <= 0 ? "text-danger-text" : "text-warning-text"}`}>{r.saleable_qty}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

async function DepotDashboard({ ctx }: { ctx: AppContext }) {
  const t = await getTranslations("dashboard");
  const td = await getTranslations("dues");
  const ta = await getTranslations("attention");
  const { from, to } = periodFromParams({});
  const prev = presetRange("lastMonth");
  const today = todayDhaka();
  const from30 = addDaysToDate(today, -29);
  const [overview, before, expiring, ageing, lowStock, bills, daily] = await Promise.all([
    rpc<Record<string, number>>("depot_overview", { p_from: from, p_to: to }),
    rpc<Record<string, number>>("depot_overview", { p_from: prev.from, p_to: prev.to }),
    rpc<{ shop_id: string; name: string; expires_at: string; status: string }[]>("expiring_shops"),
    rpc<AgeingRow[]>("shop_dues_ageing", { p_shop_id: null }),
    rpc<LowStock[]>("low_stock", { p_shop_id: ctx.shop.id }),
    rpc<{ purchase_id: string }[]>("supplier_bills_due", { p_shop_id: ctx.shop.id, p_days: 7 }),
    rpc<DayRow[]>("report_sales", { p_shop_id: null, p_from: from30, p_to: today, p_group: "day" }),
  ]);
  const series = dailyBars(daily, from30, today);
  const windowTotal = series.reduce((a, b) => a + b.value, 0);
  // G1: a total due says nothing about whether it is collectable. The money that
  // has sat over 60 days is what the depot has to chase.
  const overSixty = (ageing ?? []).reduce((a, r) => a + Number(r.d61_90_paisa ?? 0) + Number(r.over_90_paisa ?? 0), 0);
  const shortages = overview?.open_shortages ?? 0;
  const returns = overview?.pending_returns ?? 0;
  const lows = lowStock ?? [];
  const expiringShops = expiring ?? [];
  const billsDue = (bills ?? []).length;

  const supabase = await db();
  const { data: invoices } = await supabase
    .from("depot_invoices")
    .select("id, invoice_no, status, total_paisa, created_at, shops!depot_invoices_shop_id_fkey(name)")
    .order("created_at", { ascending: false })
    .limit(6);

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
      <PageHeader
        title={await greeting(ctx.displayName)}
        description={t("subtitle", { shop: ctx.shop.name, date: formatDate(todayDhaka()) })}
        actions={
          <>
            <Button variant="outline" asChild><Link href="/purchases/new"><ShoppingCart /> {t("newPurchase")}</Link></Button>
            <Button asChild><Link href="/invoices/new"><FileText /> {t("newInvoice")}</Link></Button>
          </>
        }
      />

      {/* What the day is, and what has to be done about it, side by side. */}
      <div className="grid gap-4 lg:grid-cols-3">
        <HeroTrend
          className="lg:col-span-2"
          label={t("salesToShops")}
          value={formatBDTCompact(overview?.received_sales_paisa ?? 0)}
          delta={change(overview?.received_sales_paisa ?? 0, before?.received_sales_paisa ?? 0)}
          hint={`${t("thisMonth")} · ${t("vsLastMonth", { amount: formatBDTCompact(before?.received_sales_paisa ?? 0) })}`}
          asideLabel={t("last30")}
          asideValue={formatBDTCompact(windowTotal)}
          asideHint={t("perDay", { amount: formatBDTCompact(Math.round(windowTotal / series.length / 100) * 100) })}
          bars={series.map((b) => ({ key: b.key, title: `${formatDate(b.key)} · ${formatBDT(b.value)}`, value: b.value }))}
          topLabel={formatBDTCompact(niceMax(Math.max(...series.map((b) => b.value), 1)))}
          axisLabels={[formatDate(from30), formatDate(addDaysToDate(from30, 15)), t("today")]}
          chartLabel={t("salesTrend")}
          stats={[
            {
              key: "dues",
              label: t("shopDues"),
              value: formatBDTCompact(overview?.dues_paisa ?? 0),
              hint: overSixty > 0 ? td("overSixty", { amount: formatBDTCompact(overSixty) }) : undefined,
            },
            {
              key: "pay",
              label: t("payments"),
              value: formatBDTCompact(overview?.payments_paisa ?? 0),
              delta: change(overview?.payments_paisa ?? 0, before?.payments_paisa ?? 0),
            },
            { key: "stock", label: t("stockValue"), value: formatBDTCompact(overview?.stock_value_paisa ?? 0) },
          ]}
        />
        <NeedsAttention items={alerts} passed={passed} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Section title={t("expiring")} bodyClassName="p-0">
          {expiringShops.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground md:px-5">{t("expiringEmpty")}</p>
          ) : (
            <ul className="divide-y">
              {expiringShops.map((s) => (
                <li key={s.shop_id}>
                  <Link href={`/shops/${s.shop_id}?tab=subscription`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface md:px-5">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">{s.name}</span>
                      <span className="text-xs text-muted-foreground">{t("expiresOn", { date: formatDate(s.expires_at) })}</span>
                    </div>
                    <StatusBadge status={s.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <LowStockList rows={lows} title={t("lowStock")} empty={t("lowStockEmpty")} reorderAt={(level) => t("reorderAt", { level })} />
        <Section title={t("recentInvoices")} bodyClassName="p-0">
          <ul className="divide-y">
            {((invoices ?? []) as unknown as RecentInvoice[]).map((i) => (
              <li key={i.id}>
                <Link href={`/invoices/${i.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface md:px-5">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">#{i.invoice_no} · {i.shops?.name}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(i.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Money paisa={i.total_paisa} className="text-sm font-semibold" />
                    <StatusBadge status={i.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </>
  );
}

async function ShopDashboard({ ctx }: { ctx: AppContext }) {
  const t = await getTranslations("dashboard");
  const ta = await getTranslations("attention");
  const today = todayDhaka();
  const yesterday = addDaysToDate(today, -1);
  const { from } = periodFromParams({});
  const prev = presetRange("lastMonth");
  type SalesRow = { bills: number; sales_paisa: number; gross_profit_paisa: number };
  const [todayRows, yesterdayRows, monthRows, lastMonthRows, lowStock, daily] = await Promise.all([
    rpc<SalesRow[]>("report_sales", { p_shop_id: ctx.shop.id, p_from: today, p_to: today, p_group: "year" }),
    rpc<SalesRow[]>("report_sales", { p_shop_id: ctx.shop.id, p_from: yesterday, p_to: yesterday, p_group: "year" }),
    rpc<SalesRow[]>("report_sales", { p_shop_id: ctx.shop.id, p_from: from, p_to: today, p_group: "year" }),
    rpc<SalesRow[]>("report_sales", { p_shop_id: ctx.shop.id, p_from: prev.from, p_to: prev.to, p_group: "year" }),
    rpc<LowStock[]>("low_stock", { p_shop_id: ctx.shop.id }),
    rpc<DayRow[]>("report_sales", { p_shop_id: ctx.shop.id, p_from: addDaysToDate(today, -29), p_to: today, p_group: "day" }),
  ]);
  const sum = (rows: SalesRow[] | null, key: keyof SalesRow) => (rows ?? []).reduce((a, r) => a + Number(r[key]), 0);
  const from30 = addDaysToDate(today, -29);
  const series = dailyBars(daily, from30, today);
  const windowTotal = series.reduce((a, b) => a + b.value, 0);
  const supabase = await db();
  const [{ data: dues }, { data: ledger }, { data: incoming }] = await Promise.all([
    supabase.rpc("customer_dues", { p_shop_id: ctx.shop.id }),
    supabase.from("shop_ledger_entries").select("amount_paisa").eq("shop_id", ctx.shop.id),
    supabase.from("depot_invoices").select("id, invoice_no, total_paisa, created_at").eq("shop_id", ctx.shop.id).eq("status", "sent").order("created_at"),
  ]);
  const customerDue = ((dues ?? []) as { due_paisa: number }[]).reduce((a, r) => a + Math.max(0, Number(r.due_paisa)), 0);
  const depotDue = ((ledger ?? []) as { amount_paisa: number }[]).reduce((a, r) => a + Number(r.amount_paisa), 0);
  const waiting = incoming ?? [];
  const lows = lowStock ?? [];
  const todaySales = sum(todayRows, "sales_paisa");
  const yesterdaySales = sum(yesterdayRows, "sales_paisa");

  const alerts: Attention[] = [];
  const passed: string[] = [];
  const add = (on: boolean, item: Attention, ok: string) => (on ? alerts.push(item) : passed.push(ok));
  add(waiting.length > 0, { key: "in", tone: "warning", icon: Inbox, href: "/invoices", title: ta("incoming.title", { count: waiting.length }), body: ta("incoming.body") }, ta("incomingOk"));
  add(depotDue > 0, { key: "depot", tone: "warning", icon: TrendingDown, href: "/ledger", title: ta("depotDue.title", { amount: formatBDT(depotDue) }), body: ta("depotDue.body") }, ta("depotDueOk"));
  add(lows.length > 0, { key: "low", tone: lows.some((r) => r.saleable_qty <= 0) ? "danger" : "warning", icon: PackageX, href: "/stock", title: ta("lowStock.title", { count: lows.length }), body: ta("lowStock.body") }, ta("lowStockOk"));

  return (
    <>
      <PageHeader
        title={await greeting(ctx.displayName)}
        description={t("subtitle", { shop: ctx.shop.name, date: formatDate(today) })}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <HeroTrend
          className="lg:col-span-2"
          label={t("todaySales")}
          value={formatBDTCompact(todaySales)}
          delta={change(todaySales, yesterdaySales)}
          hint={`${t("bills", { count: sum(todayRows, "bills") })} · ${t("vsYesterday", { amount: formatBDTCompact(yesterdaySales) })}`}
          asideLabel={t("last30")}
          asideValue={formatBDTCompact(windowTotal)}
          asideHint={t("perDay", { amount: formatBDTCompact(Math.round(windowTotal / series.length / 100) * 100) })}
          bars={series.map((b) => ({ key: b.key, title: `${formatDate(b.key)} · ${formatBDT(b.value)}`, value: b.value }))}
          topLabel={formatBDTCompact(niceMax(Math.max(...series.map((b) => b.value), 1)))}
          axisLabels={[formatDate(from30), formatDate(addDaysToDate(from30, 15)), t("today")]}
          chartLabel={t("salesTrend")}
          stats={[
            {
              key: "month",
              label: t("monthSales"),
              value: formatBDTCompact(sum(monthRows, "sales_paisa")),
              delta: change(sum(monthRows, "sales_paisa"), sum(lastMonthRows, "sales_paisa")),
              hint: t("bills", { count: sum(monthRows, "bills") }),
            },
            {
              key: "profit",
              label: t("monthProfit"),
              value: formatBDTCompact(sum(monthRows, "gross_profit_paisa")),
              delta: change(sum(monthRows, "gross_profit_paisa"), sum(lastMonthRows, "gross_profit_paisa")),
            },
            { key: "cust", label: t("customerDues"), value: formatBDTCompact(customerDue) },
          ]}
        />
        <NeedsAttention items={alerts} passed={passed} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Section title={t("incoming")} bodyClassName="p-0">
          {waiting.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground md:px-5">{t("incomingEmpty")}</p>
          ) : (
            <ul className="divide-y">
              {waiting.map((i: { id: string; invoice_no: number; total_paisa: number; created_at: string }) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-5">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">#{i.invoice_no}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(i.created_at)} · <Money paisa={i.total_paisa} /></span>
                  </div>
                  <Button size="sm" asChild><Link href={`/invoices/${i.id}`}>{t("receive")}</Link></Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
        {/* Beside the incoming invoices, not under them: with the attention
            panel moved up, a full-width row left half the screen blank. */}
        <LowStockList rows={lows} title={t("lowStock")} empty={t("lowStockEmpty")} reorderAt={(level) => t("reorderAt", { level })} />
      </div>
    </>
  );
}

export default async function DashboardPage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  return ctx.role === "depot_admin" ? <DepotDashboard ctx={ctx} /> : <ShopDashboard ctx={ctx} />;
}
