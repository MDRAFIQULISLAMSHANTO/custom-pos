import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  AlertTriangle, CalendarClock, CircleAlert, ClipboardCheck, HandCoins, Inbox, PackageX, ShoppingBag, ShoppingCart, TrendingDown, Truck, Undo2, Users, Wallet,
} from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getRule, rpc } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { addDaysToDate, daysBetween, spanRange, todayDhaka } from "@/lib/dates";
import { chartScale } from "@/lib/chart";
import { docNo } from "@/lib/doc-no";
import { getDates } from "@/lib/server-dates";
import { param, pick, previousPeriod, type SearchParams } from "@/lib/params";
import type { AppContext } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { StatCard, type Delta } from "@/components/app/stat-card";
import { NeedsAttention, type Attention } from "@/components/app/needs-attention";
import { SalesChart, type ChartPoint } from "@/components/app/sales-chart";
import { RankBars } from "@/components/app/rank-bars";
import { SplitBar } from "@/components/app/split-bar";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import type { AgeingRow } from "@/components/app/dues-ageing";
import { Money } from "@/components/app/money";
import { DaysFilter, ShopFilter } from "@/components/app/filters";
import { Button } from "@/components/ui/button";

/** public.dashboard_sales: everything drawn from the counter's sales, in one read. */
type Summary = {
  totals: { sales_paisa: number; gross_profit_paisa: number; bills: number };
  by_period: { period: string; sales_paisa: number }[];
  by_shop: { shop_id: string; sales_paisa: number; bills: number }[];
  top_products: { product_id: string; name: string; qty: number; sales_paisa: number }[];
  by_method: { method: string; amount_paisa: number }[];
};
type Pay = Summary["by_method"][number];
type ShopDue = { shop_id: string; shop_name: string; shop_type: "own_business" | "partnership"; due_paisa: number };
type Waiting = { id: string; invoice_no: number; shop_id: string; created_at: string };
type Short = { qty: number; depot_invoice_items: { depot_invoices: { id: string; invoice_no: number; shop_id: string } | null } | null };
type Params = Record<string, string | string[] | undefined>;

/** Counter takings by method, in a fixed order so each method keeps its colour whatever the period holds. */
const METHODS = ["cash", "bkash", "nagad", "rocket", "card_bank"] as const;
/** PostgREST answers with at most this many rows. */
const LIMIT = 1000;

const n = (v: unknown) => Number(v ?? 0);

/** With nothing before it there is no honest percentage, so the card goes without one. */
function change(now: number, before: number): Delta | undefined {
  return before > 0 ? { pct: ((now - before) / before) * 100 } : undefined;
}

/** The last 1, 7 or 30 days, today included. */
function periodOf(sp: Params) {
  const days = Number(pick(sp, "days", ["1", "7", "30"]) ?? 7);
  const to = todayDhaka();
  return { days, from: addDaysToDate(to, 1 - days), to };
}

/** One bar per day of the period, empty ones included: a quiet week must not look like a busy one. */
async function chartPoints(rows: Summary["by_period"] | undefined, from: string, to: string): Promise<ChartPoint[]> {
  const t = await getTranslations("dashboard");
  const { formatDate, formatTick } = await getDates();
  const bars = daysBetween(from, to) + 1;
  const by = new Map((rows ?? []).map((r) => [r.period, n(r.sales_paisa)]));
  const out: ChartPoint[] = [];
  for (let d = from; d <= to; d = addDaysToDate(d, 1)) {
    const v = by.get(d) ?? 0;
    out.push({ key: d, label: formatDate(d), tick: d === to ? t("today") : formatTick(d, bars), amount: formatBDT(v), value: v });
  }
  return out;
}

function query(values: Record<string, string | null | undefined>) {
  return new URLSearchParams(Object.entries(values).filter((e): e is [string, string] => Boolean(e[1]))).toString();
}

/** "1 to 7 Jan 2027. Updated 4:30 pm." */
async function updatedLine(from: string, to: string) {
  const t = await getTranslations("dashboard");
  const { formatDate, formatTime } = await getDates();
  const time = formatTime(new Date());
  return from === to ? t("updatedToday", { date: formatDate(to), time }) : t("updated", { from: formatDate(from), to: formatDate(to), time });
}

async function PaymentMix({ pays }: { pays: Pay[] | undefined }) {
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
      shares={slices.map((s) => (taken > 0 ? `${Math.round((s.value / taken) * 100)}%` : ""))}
      footer={due > 0 ? t("putOnDue", { amount: formatBDT(due) }) : taken === 0 ? t("noPayments") : undefined}
    />
  );
}

async function TopProducts({ rows, href }: { rows: Summary["top_products"] | undefined; href: string }) {
  const t = await getTranslations("dashboard");
  return (
    <RankBars
      id="top-products"
      title={t("topProducts")}
      empty={t("chartEmpty")}
      actions={<Link href={href} className="text-action">{t("seeAll")}</Link>}
      rows={(rows ?? []).map((p) => ({
        key: p.product_id,
        label: p.name,
        sub: t("soldQty", { count: n(p.qty) }),
        value: n(p.sales_paisa),
        amount: formatBDT(n(p.sales_paisa)),
        href: `/stock/${p.product_id}`,
      }))}
    />
  );
}

async function DepotDashboard({ ctx, sp }: { ctx: AppContext; sp: Params }) {
  const t = await getTranslations("dashboard");
  const ta = await getTranslations("attention");
  const tc = await getTranslations("common");
  const { formatDate } = await getDates();
  const supabase = await db();
  const { days, from, to } = periodOf(sp);
  const prev = previousPeriod(from, to);

  const dues = (await rpc<ShopDue[]>("shop_dues")) ?? [];
  const requested = param(sp, "shop");
  const shop = dues.find((s) => s.shop_id === requested)?.shop_id ?? null;
  const mine = (id: string | undefined) => !shop || id === shop;
  const paidRange = { from: spanRange(prev.from, prev.to).from.toISOString(), to: spanRange(to, to).to.toISOString() };
  const ownShop = ctx.shop.id;

  const [now, then, { data: payments }, { data: waitingRows }, { data: shortRows }, { data: returnRows }, { data: countRows }, expiring, ageing, bills, low] =
    await Promise.all([
      rpc<Summary>("dashboard_sales", { p_shop_id: shop, p_from: from, p_to: to, p_group: "day" }),
      rpc<Summary>("dashboard_sales", { p_shop_id: shop, p_from: prev.from, p_to: prev.to, p_group: "year" }),
      supabase.from("shop_payments").select("shop_id, amount_paisa, received_at").gte("received_at", paidRange.from).lt("received_at", paidRange.to)
        .order("received_at", { ascending: false }).limit(LIMIT),
      supabase.from("depot_invoices").select("id, invoice_no, shop_id, created_at").eq("status", "sent").order("created_at").limit(LIMIT),
      supabase.from("invoice_shortages").select("qty, depot_invoice_items(depot_invoices(id, invoice_no, shop_id))").is("resolution", null).limit(LIMIT),
      supabase.from("shop_returns").select("shop_id").eq("status", "pending").limit(LIMIT),
      supabase.from("stock_counts").select("shop_id").eq("status", "submitted").limit(LIMIT),
      rpc<{ shop_id: string; name: string; expires_at: string }[]>("expiring_shops"),
      rpc<AgeingRow[]>("shop_dues_ageing", { p_shop_id: null }),
      rpc<{ purchase_id: string }[]>("supplier_bills_due", { p_shop_id: ownShop, p_days: 7 }),
      rpc<{ product_id: string }[]>("low_stock", { p_shop_id: ownShop }),
    ]);

  const name = new Map(dues.map((d) => [d.shop_id, d.shop_name]));
  const names = (ids: string[]) => {
    const all = [...new Set(ids)].map((id) => name.get(id) ?? "—");
    if (all.length <= 2) return all.join(", ");
    return ta("andMore", { names: all.slice(0, 2).join(", "), count: all.length - 2 });
  };
  const start = spanRange(from, from).from.toISOString();
  const paid = new Map<string, number>();
  let paidNow = 0;
  let paidBefore = 0;
  for (const p of (payments ?? []) as { shop_id: string; amount_paisa: number; received_at: string }[]) {
    if (!mine(p.shop_id)) continue;
    if (new Date(p.received_at) < new Date(start)) paidBefore += n(p.amount_paisa);
    else {
      paidNow += n(p.amount_paisa);
      paid.set(p.shop_id, (paid.get(p.shop_id) ?? 0) + n(p.amount_paisa));
    }
  }

  const inScope = dues.filter((d) => mine(d.shop_id));
  // What is owed and what was paid ahead stay two figures: one shop's advance is not another's payment.
  const owed = inScope.reduce((a, d) => a + Math.max(0, n(d.due_paisa)), 0);
  const advance = inScope.reduce((a, d) => a + Math.max(0, -n(d.due_paisa)), 0);
  const owing = inScope.filter((d) => n(d.due_paisa) > 0).length;
  const sold = new Map((now?.by_shop ?? []).map((r) => [r.shop_id, r]));
  const sales = n(now?.totals.sales_paisa);

  const waiting = ((waitingRows ?? []) as Waiting[]).filter((r) => mine(r.shop_id));
  const shorts = ((shortRows ?? []) as unknown as Short[]).map((s) => ({ qty: s.qty, inv: s.depot_invoice_items?.depot_invoices })).filter((s) => mine(s.inv?.shop_id));
  const returns = ((returnRows ?? []) as { shop_id: string }[]).filter((r) => mine(r.shop_id));
  const counts = ((countRows ?? []) as { shop_id: string }[]).filter((r) => mine(r.shop_id));
  const ending = (expiring ?? []).filter((e) => mine(e.shop_id));
  const late = (ageing ?? []).filter((r) => mine(r.shop_id) && n(r.d61_90_paisa) + n(r.over_90_paisa) > 0);
  const lateTotal = late.reduce((a, r) => a + n(r.d61_90_paisa) + n(r.over_90_paisa), 0);
  const shopQuery = shop ? `&shop=${shop}` : "";

  const attention: Attention[] = [
    { key: "waiting", icon: Truck, title: ta("waiting"), count: waiting.length, body: waiting[0] && ta("oldest", { date: formatDate(waiting[0].created_at) }), href: `/invoices?status=sent${shopQuery}` },
    { key: "short", icon: AlertTriangle, title: ta("short"), count: new Set(shorts.map((s) => s.inv?.id)).size,
      body: ta("shortBody", { names: names(shorts.flatMap((s) => (s.inv ? [s.inv.shop_id] : []))), units: shorts.reduce((a, s) => a + s.qty, 0) }), href: `/invoices?status=short${shopQuery}` },
    { key: "returns", icon: Undo2, title: ta("returnsWaiting"), count: returns.length, body: names(returns.map((r) => r.shop_id)), href: "/returns?status=pending" },
    { key: "counts", icon: ClipboardCheck, title: ta("counts"), count: counts.length, body: names(counts.map((r) => r.shop_id)), href: "/stock-count?status=submitted" },
    { key: "late", icon: TrendingDown, urgent: true, title: ta("late"), count: late.length, body: ta("lateBody", { amount: formatBDT(lateTotal) }), href: "/reports?tab=dues" },
    { key: "ending", icon: CalendarClock, title: ta("ending"), count: ending.length, body: ending[0] && ta("endingBody", { shop: ending[0].name, date: formatDate(ending[0].expires_at) }), href: "/shops?show=ending" },
    // The depot's own work, so it goes when one shop is picked.
    ...(shop ? [] : [
      { key: "bills", icon: ShoppingBag, title: ta("bills"), count: (bills ?? []).length, body: ta("billsBody"), href: "/suppliers?show=owed" },
      { key: "low", icon: PackageX, title: ta("low"), count: (low ?? []).length, body: ta("lowBody"), href: "/stock?view=low" },
    ]),
  ];
  const need = attention.reduce((a, r) => a + r.count, 0);
  const before = t("before", { days });
  const points = await chartPoints(now?.by_period, from, to);
  const period = query({ from, to, shop });
  const balances = [...inScope].sort((a, b) => n(b.due_paisa) - n(a.due_paisa) || a.shop_name.localeCompare(b.shop_name));

  if (dues.length === 0) {
    return (
      <>
        <PageHeader title={t("title")} description={await updatedLine(to, to)} />
        <EmptyState title={t("emptyDepot")} description={t("emptyDepotBody")} action={<Button asChild><Link href="/shops">{t("openShops")}</Link></Button>} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={await updatedLine(from, to)}
        actions={<><ShopFilter shops={dues.map((s) => ({ id: s.shop_id, name: s.shop_name }))} value={shop} plain /><DaysFilter value={days} /></>}
      />

      <section aria-label={t("keyFigures")} className="mb-4 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard href={`/reports?tab=sales&${period}`} icon={ShoppingCart} label={t("shopSales")} value={formatBDT(sales)}
          delta={change(sales, n(then?.totals.sales_paisa))} hint={n(then?.totals.sales_paisa) > 0 ? before : t("bills", { count: n(now?.totals.bills) })} />
        <StatCard href={`/accounting/day-book?${query({ from, to })}`} icon={HandCoins} label={t("paidToDepot")} value={formatBDT(paidNow)}
          delta={change(paidNow, paidBefore)} hint={paidBefore > 0 ? before : t("nothingBefore", { days })} />
        <StatCard href="/shops?show=owing" icon={Wallet} label={t("shopsOwe")} value={formatBDT(owed)}
          hint={advance > 0 ? t("owingAdvance", { count: owing, amount: formatBDT(advance) }) : t("owing", { count: owing })} />
        <StatCard href="#attention-title" icon={CircleAlert} label={t("needAttention")} value={String(need)} hint={t("allPeriods")} />
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <SalesChart
          id="sales-chart"
          title={t("shopSales")}
          note={t("chartNote", { shop: shop ? (name.get(shop) ?? "") : tc("allShops") })}
          hint={t("chartHint")}
          points={points}
          scale={chartScale(points.map((p) => p.value))}
          empty={t("chartEmpty")}
          tableLabel={t("asTable")}
          columns={[t("colDay"), t("sales")]}
        />
        <NeedsAttention items={attention} />
      </div>

      <Section id="shop-balances" title={t("shopBalances")} className="mt-4" bodyClassName="p-0"
        actions={<Link href="/shops" className="text-action">{t("seeAll")}</Link>}>
        <p className="-mt-3 px-4 pb-3 text-sm text-muted-foreground md:-mt-4 md:px-6">{t("highestFirst")}</p>
        <DataList
          rows={balances.slice(0, 8)}
          rowKey={(r) => r.shop_id}
          columns={[
            { key: "shop", header: t("colShop"), cell: (r) => r.shop_name },
            { key: "type", header: t("colType"), cell: (r) => tc(`shopType.${r.shop_type}`) },
            { key: "sales", header: t("colSales"), align: "right", cell: (r) => <Money paisa={n(sold.get(r.shop_id)?.sales_paisa)} /> },
            { key: "paid", header: t("paidToDepot"), align: "right", cell: (r) => <Money paisa={paid.get(r.shop_id) ?? 0} /> },
            { key: "due", header: t("colDue"), align: "right", cell: (r) => <Balance paisa={n(r.due_paisa)} advance={tc("advance")} /> },
            { key: "act", header: <span className="sr-only">{tc("actions")}</span>, align: "right", cell: (r) => (
              <Link href={`/shops/${r.shop_id}?tab=ledger`} className="text-action" aria-label={t("openLedgerOf", { shop: r.shop_name })}>{t("openLedger")}</Link>
            ) },
          ]}
          href={(r) => `/shops/${r.shop_id}`}
          mobile={(r) => ({
            title: r.shop_name,
            subtitle: `${tc(`shopType.${r.shop_type}`)} · ${t("soldFor", { amount: formatBDT(n(sold.get(r.shop_id)?.sales_paisa)) })}`,
            right: <Balance paisa={n(r.due_paisa)} advance={tc("advance")} />,
          })}
        />
      </Section>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <TopProducts rows={now?.top_products} href={`/reports?tab=products&${period}`} />
        <PaymentMix pays={now?.by_method} />
      </div>
    </>
  );
}

/** A minus balance is money paid ahead, so it is said in words. */
function Balance({ paisa, advance }: { paisa: number; advance: string }) {
  if (paisa >= 0) return <Money paisa={paisa} className="font-medium" />;
  return <span className="whitespace-nowrap">{advance} <Money paisa={-paisa} /></span>;
}

async function ShopDashboard({ ctx, sp }: { ctx: AppContext; sp: Params }) {
  const t = await getTranslations("dashboard");
  const ta = await getTranslations("attention");
  const { formatDate } = await getDates();
  const supabase = await db();
  const { days, from, to } = periodOf(sp);
  const today = todayDhaka();
  const shopId = ctx.shop.id;
  const partner = ctx.shop.type === "partnership";

  const [now, todaySales, { data: dues }, due, { data: incoming }, { data: shortRows }, { data: returnRows }, { data: countRows }, low, { data: opening }, { data: stocked }, share] =
    await Promise.all([
      rpc<Summary>("dashboard_sales", { p_shop_id: shopId, p_from: from, p_to: to, p_group: "day" }),
      rpc<Summary>("dashboard_sales", { p_shop_id: shopId, p_from: today, p_to: today, p_group: "day" }),
      supabase.rpc("customer_dues", { p_shop_id: shopId }).gt("due_paisa", 0).limit(LIMIT),
      supabase.rpc("shop_dues").eq("shop_id", shopId).maybeSingle<{ due_paisa: number }>(),
      supabase.from("depot_invoices").select("id, invoice_no, created_at").eq("shop_id", shopId).eq("status", "sent").order("created_at"),
      supabase.from("invoice_shortages").select("qty, depot_invoice_items!inner(depot_invoices!inner(id, invoice_no, shop_id))").is("resolution", null)
        .eq("depot_invoice_items.depot_invoices.shop_id", shopId),
      supabase.from("customer_returns").select("id, sales(bill_no)").eq("shop_id", shopId).eq("status", "pending").order("created_at"),
      supabase.from("stock_counts").select("id").eq("shop_id", shopId).eq("status", "rejected"),
      rpc<{ product_id: string; name: string; saleable_qty: number }[]>("low_stock", { p_shop_id: shopId }),
      supabase.from("shops").select("needs_opening, opening_signed_at").eq("id", shopId).maybeSingle(),
      supabase.from("stock_balances").select("product_id").eq("shop_id", shopId).limit(1),
      partner ? getRule<number | null>("partnership_profit_share_pct", shopId) : null,
    ]);

  const owing = (dues ?? []) as { due_paisa: number }[];
  const customerDue = owing.reduce((a, r) => a + n(r.due_paisa), 0);
  const depotDue = n(due.data?.due_paisa);
  const waiting = (incoming ?? []) as { id: string; invoice_no: number; created_at: string }[];
  const shorts = (shortRows ?? []) as unknown as Short[];
  const shortInvoices = [...new Map(shorts.flatMap((s) => { const i = s.depot_invoice_items?.depot_invoices; return i ? [[i.id, i] as const] : []; })).values()];
  const returns = (returnRows ?? []) as unknown as { id: string; sales: { bill_no: number } | null }[];
  const recounts = (countRows ?? []) as { id: string }[];
  const lows = low ?? [];
  const unsigned = Boolean(opening?.needs_opening && !opening.opening_signed_at);

  const attention: Attention[] = [
    { key: "opening", icon: ClipboardCheck, urgent: true, title: ta("opening.title"), body: ta("opening.body"), count: unsigned ? 1 : 0, href: "/opening" },
    { key: "in", icon: Truck, title: ta("toReceive"), count: waiting.length,
      body: waiting[0] && ta("toReceiveBody", { no: docNo("invoice", waiting[0].invoice_no), date: formatDate(waiting[0].created_at) }),
      href: waiting.length === 1 ? `/invoices/${waiting[0]!.id}` : "/invoices?status=sent" },
    { key: "short", icon: AlertTriangle, title: ta("shortWithDepot"), count: shortInvoices.length,
      body: shortInvoices[0] && ta("shortWithDepotBody", { no: docNo("invoice", shortInvoices[0].invoice_no), units: shorts.reduce((a, s) => a + s.qty, 0) }),
      href: shortInvoices.length === 1 ? `/invoices/${shortInvoices[0]!.id}` : "/invoices?status=short" },
    { key: "returns", icon: Undo2, title: ta("toDecide"), count: returns.length, body: returns[0]?.sales ? ta("bill", { no: returns[0].sales.bill_no }) : undefined, href: "/returns?tab=customer&status=pending" },
    { key: "recount", icon: ClipboardCheck, title: ta("recount"), count: recounts.length, body: ta("recountBody"), href: "/stock-count?status=rejected" },
    { key: "low", icon: PackageX, title: ta("low"), count: lows.length, body: ta("lowBody"), href: "/stock?view=low" },
  ];
  const points = await chartPoints(now?.by_period, from, to);
  const period = query({ from, to });
  const fresh = (stocked ?? []).length === 0 && n(now?.totals.bills) === 0;

  return (
    <>
      <PageHeader title={t("title")} description={await updatedLine(today, today)}
        actions={!fresh && <Button asChild><Link href="/sell"><ShoppingCart /> {t("sell")}</Link></Button>} />

      {fresh ? (
        <>
          <EmptyState
            title={t("emptyShop")}
            description={t("emptyShopBody")}
            icon={<Inbox className="size-6" aria-hidden />}
            action={<div className="flex flex-wrap justify-center gap-2">
              <Button asChild><Link href="/invoices">{t("receiveGoods")}</Link></Button>
              {!partner && <Button variant="outline" asChild><Link href="/products">{t("addOwnProduct")}</Link></Button>}
            </div>}
          />
          <div className="mt-4"><NeedsAttention items={attention} /></div>
        </>
      ) : (
        <>
          <section aria-label={t("keyFigures")} className="mb-4 grid gap-3 sm:grid-cols-3 md:gap-4">
            <StatCard href={`/reports?tab=sales&${query({ from: today, to: today })}`} icon={ShoppingCart} label={t("salesToday")} value={formatBDT(n(todaySales?.totals.sales_paisa))}
              hint={t("bills", { count: n(todaySales?.totals.bills) })} />
            <StatCard href="/customers?view=due" icon={Users} label={t("customersOwe")} value={formatBDT(customerDue)} hint={t("customersCount", { count: owing.length })} />
            <StatCard href="/ledger" icon={Wallet} label={depotDue < 0 ? t("advanceWithDepot") : t("weOwe")} value={formatBDT(Math.abs(depotDue))} hint={t("openLedger")} />
          </section>

          {partner && (
            <div className="card-surface mb-4 flex items-center gap-3 px-4 py-3 md:px-6">
              <HandCoins className="size-5 shrink-0" aria-hidden />
              <p className="flex flex-col text-sm">
                <span className="font-display font-medium">{share === null ? t("shareNotSet") : t("yourShare", { pct: 100 - n(share) })}</span>
                <span className="text-muted-foreground">{share === null ? t("shareNotSetBody") : t("depotShare", { pct: n(share) })}</span>
              </p>
            </div>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
            <SalesChart
              id="sales-chart"
              title={t("ourSales")}
              note={from === to ? t("rangeDay", { date: formatDate(to) }) : t("range", { from: formatDate(from), to: formatDate(to) })}
              actions={<DaysFilter value={days} />}
              hint={t("chartHint")}
              points={points}
              scale={chartScale(points.map((p) => p.value))}
              empty={t("chartEmpty")}
              tableLabel={t("asTable")}
              columns={[t("colDay"), t("sales")]}
            />
            <NeedsAttention items={attention} />
          </div>

          <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
            <TopProducts rows={now?.top_products} href={`/reports?tab=products&${period}`} />
            <PaymentMix pays={now?.by_method} />
          </div>
        </>
      )}
    </>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const sp = await searchParams;
  return ctx.role === "depot_admin" ? <DepotDashboard ctx={ctx} sp={sp} /> : <ShopDashboard ctx={ctx} sp={sp} />;
}
