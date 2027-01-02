import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getRule, rpc } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { addDaysToDate, businessDate, daysBetween, spanRange, todayDhaka } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { param, periodFromParams, pick, type SearchParams } from "@/lib/params";
import type { Shop } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Sums } from "@/components/app/sums";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, PeriodFilter, SelectFilter, TabFilter } from "@/components/app/filters";
import { PrintButton } from "@/components/app/print-button";
import { LEDGER_TYPES, LedgerSums, LedgerView, type LedgerRow } from "@/components/app/ledger-view";
import { OpenCharges, type OpenCharge } from "@/components/app/open-charges";
import { UsersPanel } from "@/components/app/users-panel";
import { withSignInNames } from "@/lib/sign-in-names";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import { AdjustmentButton, EditShopButton, OpeningBalanceButton, RecordPaymentButton, RulesForm } from "../shop-forms";
import { ShareForm } from "./share-form";
import { ExpiryForm, SubscriptionForm } from "./subscription-form";

const SHOP_RULES = {
  partnership: [
    { key: "partnership_billing_mode", kind: "choice" as const, options: ["on_arrival", "after_sale"] },
  ],
  own_business: [
    { key: "depot_visibility_own_business", kind: "choice" as const, options: ["depot_products_only", "everything"] },
    { key: "expiry_grace_days", kind: "number" as const },
  ],
  common: [
    { key: "cash_shift_required", kind: "choice" as const, options: ["true", "false"] },
    { key: "cash_drawers", kind: "number" as const },
    { key: "expenses_from_drawer", kind: "choice" as const, options: ["false", "true"] },
    { key: "default_reorder_level", kind: "number" as const },
    { key: "customer_returns_enabled", kind: "choice" as const, options: ["true", "false"] },
    { key: "idle_lock_minutes", kind: "number" as const },
  ],
};

type Pause = { id: string; paused_at: string; resumed_at: string | null; days_credited: number | null; new_expires_at: string | null; reason: string | null };
type Renewal = { id: string; plan: string; amount_paisa: number; period_to: string; created_at: string };
type Change = { id: string; at: string; what: string; note: string | null; end: string | null; amount: number | null };

export default async function ShopPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requireRole("depot_admin");
  const t = await getTranslations("shops");
  const tl = await getTranslations("ledger");
  const ti = await getTranslations("invoices");
  const tc = await getTranslations("common");
  const { formatDate } = await getDates();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await db();
  const { data: shopRow } = await supabase.from("shops").select("*").eq("id", id).maybeSingle();
  if (!shopRow) notFound();
  const shop = shopRow as Shop;
  const trades = shop.type !== "depot";
  const tabParam = param(sp, "tab");
  const tabs = ["overview", "users",
    ...(shop.type === "own_business" ? ["subscription"] : []), ...(shop.type === "partnership" ? ["share"] : []),
    ...(trades ? ["ledger", "rules"] : [])];
  const tab = tabs.includes(tabParam ?? "") ? tabParam! : "overview";
  const [{ data: balance }, { data: status }] = await Promise.all([
    supabase.rpc("shop_dues").eq("shop_id", id).maybeSingle<{ due_paisa: number }>(),
    supabase.rpc("expiring_shops"),
  ]);
  const due = Number(balance?.due_paisa ?? 0);
  // `expiring_shops` only lists the shops near or past expiry, so the fallback
  // has to say why a shop is shut when it is shut for another reason.
  const reported = ((status ?? []) as { shop_id: string; status: string }[]).find((s) => s.shop_id === id)?.status;
  const shopStatus = !shop.is_active ? "closed" : shop.paused_at ? "paused" : (reported ?? "active");
  const today = todayDhaka();

  let body: React.ReactNode = null;
  if (tab === "overview") {
    const details = (
      <Section title={t("details")} actions={<EditShopButton shop={shop} />}>
        <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
          {([
            [t("type"), tc(`shopType.${shop.type}`)],
            [t("phone"), shop.phone ?? "—"],
            [t("address"), shop.address ?? "—"],
            [t("openedOn"), formatDate(shop.created_at)],
            ...(trades ? [[tc("status"), <StatusBadge key="s" status={shopStatus} />]] : []),
            ...(shop.needs_opening ? [[t("openingFigures"), shop.opening_signed_at ? formatDate(shop.opening_signed_at) : t("openingWaiting")]] : []),
          ] as [string, React.ReactNode][]).map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 font-display font-medium wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>
    );
    if (!trades) body = details;
    else {
      const week = { p_from: addDaysToDate(today, -6), p_to: today };
      const weekRange = spanRange(week.p_from, today);
      const month = spanRange(`${today.slice(0, 7)}-01`, today);
      const [pnl, { data: paid }, { count: waiting }, { data: entries }] = await Promise.all([
        rpc<{ sales_paisa: number; private_shops: number }>("shops_pnl", { p_shop_id: id, ...week }),
        supabase.from("shop_payments").select("amount_paisa").eq("shop_id", id)
          .gte("received_at", weekRange.from.toISOString()).lt("received_at", weekRange.to.toISOString()),
        supabase.from("depot_invoices").select("id", { count: "exact", head: true }).eq("shop_id", id).eq("status", "sent"),
        supabase.rpc("shop_ledger", { p_shop_id: id, p_from: month.from.toISOString(), p_to: month.to.toISOString() }),
      ]);
      const ledger = (entries ?? []) as LedgerRow[];
      const opening = ledger.find((r) => r.is_opening);
      const rows = ledger.filter((r) => !r.is_opening).reverse().slice(0, 10);
      const entry = (r: LedgerRow) => [tl(`type.${r.type}` as never), r.note].filter(Boolean).join(" · ");
      const owes = (v: number) => (v < 0 ? <span className="text-sm whitespace-nowrap">{tc("advance")} {formatBDT(-v)}</span> : <Money paisa={v} />);
      body = (
        <div className="flex flex-col gap-4">
          <Section>
            <dl className="grid grid-cols-2 gap-4 rounded-lg bg-surface p-4 md:grid-cols-4">
              {([
                due < 0 ? [t("advanceNow"), formatBDT(-due)] : [t("owesNow"), formatBDT(due)],
                [t("paid7"), formatBDT(((paid ?? []) as { amount_paisa: number }[]).reduce((a, r) => a + Number(r.amount_paisa), 0))],
                [t("sales7"), pnl && Number(pnl.private_shops) === 0 ? formatBDT(Number(pnl.sales_paisa)) : t("private")],
                [t("toAccept"), waiting ?? 0],
              ] as [string, React.ReactNode][]).map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="money mt-1 font-display text-base font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section
            title={t("balanceMonth")}
            actions={
              <>
                <Button variant="outline" asChild><Link href={`/shops/${id}?tab=ledger`}>{t("openLedger")}</Link></Button>
                <Button variant="outline" asChild><Link href={`/invoices/new?shop=${id}`}>{ti("new")}</Link></Button>
              </>
            }
            bodyClassName="p-0"
          >
            <p className="-mt-2 px-4 pb-3 text-sm text-muted-foreground md:px-6">{t("startedAt", { amount: formatBDT(Number(opening?.balance_paisa ?? 0)) })}</p>
            <DataList
              rows={rows}
              rowKey={(r) => String(r.seq)}
              empty={<EmptyState title={t("noEntries")} />}
              mobile={(r) => ({ title: entry(r), subtitle: formatDate(r.entry_at), right: <Money paisa={Number(r.amount_paisa)} signed tone="plain" />, rightSub: owes(Number(r.balance_paisa)) })}
              columns={[
                { key: "date", header: tc("date"), className: "whitespace-nowrap", cell: (r) => formatDate(r.entry_at) },
                { key: "entry", header: t("entry"), cell: entry },
                { key: "change", header: t("change"), align: "right", cell: (r) => <Money paisa={Number(r.amount_paisa)} signed tone="plain" /> },
                { key: "owes", header: t("owes"), align: "right", cell: (r) => owes(Number(r.balance_paisa)) },
              ]}
            />
          </Section>
          {details}
        </div>
      );
    }
  } else if (tab === "ledger") {
    const { from, to } = periodFromParams(sp);
    const type = pick(sp, "type", LEDGER_TYPES);
    const range = spanRange(from, to);
    const [{ data: rows }, { data: charges }] = await Promise.all([
      supabase.rpc("shop_ledger", { p_shop_id: id, p_from: range.from.toISOString(), p_to: range.to.toISOString() }),
      supabase.rpc("shop_open_charges", { p_shop_id: id }),
    ]);
    body = (
      <>
        <div className="mb-4 flex flex-wrap gap-2">
          <AdjustmentButton shop={shop} />
          {!shop.opening_signed_at && <OpeningBalanceButton shop={shop} />}
          <PrintButton href={`/print/ledger/${id}?from=${from}&to=${to}`} label={tl("print")} />
        </div>
        <LedgerSums rows={(rows ?? []) as LedgerRow[]} />
        <FilterBar keys={["type"]}>
          <PeriodFilter from={from} to={to} />
          <SelectFilter label={tl("entryType")} paramName="type" value={type} allLabel={tc("all")}
            options={LEDGER_TYPES.map((v) => ({ value: v, label: tl(`type.${v}` as never) }))} />
        </FilterBar>
        <LedgerView rows={(rows ?? []) as LedgerRow[]} type={type} />
        <div className="mt-4"><OpenCharges rows={(charges ?? []) as OpenCharge[]} /></div>
      </>
    );
  } else if (tab === "users") {
    const { data } = await supabase.from("profiles").select("user_id, display_name, username, role, is_active").eq("shop_id", id).order("role").order("display_name");
    body = <UsersPanel shopId={id} shopName={shop.name} shopCode={shop.code} users={await withSignInNames(data ?? [])} roles={trades ? ["shop_admin", "staff"] : ["depot_admin"]} />;
  } else if (tab === "subscription") {
    const [{ data: renewals }, pauses, grace] = await Promise.all([
      supabase.from("subscription_renewals").select("id, plan, amount_paisa, period_to, created_at").eq("shop_id", id).order("created_at", { ascending: false }),
      rpc<Pause[]>("shop_pauses", { p_shop_id: id }),
      getRule<number>("expiry_grace_days", id),
    ]);
    const plan = ((renewals ?? []) as Renewal[])[0]?.plan;
    const changes: Change[] = [
      ...((renewals ?? []) as Renewal[]).map((r) => ({
        id: r.id, at: r.created_at, what: r.plan === "yearly" ? t("renewedYearly") : t("renewedMonthly"), note: null, end: r.period_to, amount: Number(r.amount_paisa),
      })),
      ...(pauses ?? []).flatMap((p) => [
        { id: `${p.id}-p`, at: p.paused_at, what: t("pausedRow"), note: p.reason, end: null, amount: null },
        ...(p.resumed_at ? [{ id: `${p.id}-r`, at: p.resumed_at, what: t("resumedRow", { days: p.days_credited ?? 0 }), note: null, end: p.new_expires_at, amount: null }] : []),
      ]),
    ].sort((a, b) => b.at.localeCompare(a.at));
    const ends = shop.expires_at ? businessDate(new Date(shop.expires_at)) : null;
    body = (
      <div className="flex flex-col gap-4">
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Section title={t("changeSub")}><SubscriptionForm shop={shop} ends={ends} /></Section>
          <Section title={t("now")}>
            <div className="flex flex-col gap-4">
              <StatusBadge status={shopStatus} />
              <Sums items={[
                ...(plan ? [{ label: t("plan"), value: t(`plans.${plan}` as never) }] : []),
                { label: t("ends"), value: ends ? formatDate(ends) : t("noEnd") },
                ...(ends && !shop.paused_at ? [{ label: t("daysLeft"), value: Math.max(0, daysBetween(today, ends)) }] : []),
              ]} />
              <p className="text-sm text-muted-foreground">{t("graceNote", { days: Number(grace ?? 0) })}</p>
              <ExpiryForm shopId={id} ends={ends} />
            </div>
          </Section>
        </div>
        <Section title={t("history")} bodyClassName="p-0">
          <DataList
            rows={changes}
            rowKey={(r) => r.id}
            empty={<EmptyState title={t("historyEmpty")} />}
            mobile={(r) => ({ title: r.what, subtitle: [formatDate(r.at), r.note].filter(Boolean).join(" · "), right: r.amount === null ? undefined : <Money paisa={r.amount} />, rightSub: r.end ? t("endsOn", { date: formatDate(r.end) }) : undefined })}
            columns={[
              { key: "date", header: tc("date"), className: "whitespace-nowrap", cell: (r) => formatDate(r.at) },
              { key: "what", header: t("changeCol"), cell: (r) => <>{r.what}{r.note && <span className="text-muted-foreground"> · {r.note}</span>}</> },
              { key: "end", header: t("endAfter"), className: "whitespace-nowrap", cell: (r) => (r.end ? formatDate(r.end) : "—") },
              { key: "amount", header: t("amount"), align: "right", cell: (r) => (r.amount === null ? "—" : <Money paisa={r.amount} />) },
            ]}
          />
        </Section>
      </div>
    );
  } else if (tab === "share") {
    const pct = await getRule<number | null>("partnership_profit_share_pct", id);
    body = (
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Section title={t("shareTitle")}>
          <p className="-mt-2 mb-4 text-sm text-muted-foreground">{t("shareHint")}</p>
          <ShareForm shopId={id} current={pct === null || pct === undefined ? null : Number(pct)} />
        </Section>
        <Section title={t("payingOut")}>
          <p className="mb-4 text-sm text-muted-foreground">{t("payingOutBody")}</p>
          <Button variant="outline" asChild><Link href={`/reports?tab=share&shop=${id}`}>{t("seeSplit")}</Link></Button>
        </Section>
      </div>
    );
  } else if (tab === "rules") {
    const { data } = await supabase.from("business_rules").select("key, shop_id, value");
    const rows = (data ?? []) as { key: string; shop_id: string | null; value: unknown }[];
    const values = Object.fromEntries(rows.filter((r) => r.shop_id === id).map((r) => [r.key, r.value]));
    const defaults = Object.fromEntries(rows.filter((r) => r.shop_id === null).map((r) => [r.key, r.value]));
    const defs = [...(shop.type === "partnership" ? SHOP_RULES.partnership : SHOP_RULES.own_business), ...SHOP_RULES.common];
    body = (
      <Section title={t("rulesTitle")}>
        <p className="mb-4 text-sm text-muted-foreground">{t("rulesBody")}</p>
        <RulesForm shopId={id} defs={defs} values={values} defaults={defaults} />
      </Section>
    );
  }

  return (
    <>
      <PageHeader
        title={shop.name}
        description={<><span className="font-display font-medium text-foreground">{shop.code}</span> · {tc(`shopType.${shop.type}`)}</>}
        backHref="/shops"
        backLabel={t("title")}
        actions={trades && (
          <>
            <Button variant="outline" asChild><Link href={`/reports?tab=products&shop=${id}`}>{t("productReport")}</Link></Button>
            <RecordPaymentButton shop={shop} due={due} />
          </>
        )}
      />
      <TabFilter value={tab} options={tabs.map((v) => ({ value: v, label: t(`tabs.${v}` as never) }))} />
      {body}
    </>
  );
}
