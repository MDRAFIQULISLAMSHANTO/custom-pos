import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { FileText } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { formatDate, spanRange } from "@/lib/dates";
import { param, periodFromParams, pick, type SearchParams } from "@/lib/params";
import type { Shop } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, PeriodFilter, SelectFilter, TabFilter } from "@/components/app/filters";
import { PrintButton } from "@/components/app/print-button";
import { LEDGER_TYPES, LedgerView, type LedgerRow } from "@/components/app/ledger-view";
import { OpenCharges, type OpenCharge } from "@/components/app/open-charges";
import { UsersPanel, type UserRow } from "@/components/app/users-panel";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import { AdjustmentButton, EditShopButton, OpeningBalanceButton, PauseSubscription, RecordPaymentButton, RenewForm, RulesForm } from "../shop-forms";

const SHOP_RULES = {
  partnership: [
    { key: "partnership_profit_share_pct", kind: "number" as const },
    { key: "partnership_billing_mode", kind: "choice" as const, options: ["on_arrival", "after_sale"] },
  ],
  own_business: [
    { key: "depot_visibility_own_business", kind: "choice" as const, options: ["depot_products_only", "everything"] },
    { key: "expiry_grace_days", kind: "number" as const },
  ],
  common: [
    { key: "cash_shift_required", kind: "choice" as const, options: ["true", "false"] },
    { key: "cash_drawers", kind: "number" as const },
    { key: "default_reorder_level", kind: "number" as const },
    { key: "customer_returns_enabled", kind: "choice" as const, options: ["true", "false"] },
    { key: "idle_lock_minutes", kind: "number" as const },
  ],
};

type Pause = {
  id: string; paused_at: string; resumed_at: string | null; days_credited: number | null;
  previous_expires_at: string | null; new_expires_at: string | null; reason: string | null;
};

type Renewal = { id: string; plan: string; amount_paisa: number; period_from: string; period_to: string; created_at: string };

export default async function ShopPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requireRole("depot_admin");
  const t = await getTranslations("shops");
  const tl = await getTranslations("ledger");
  const ti = await getTranslations("invoices");
  const tc = await getTranslations("common");
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await db();
  const { data: shopRow } = await supabase.from("shops").select("*").eq("id", id).maybeSingle();
  if (!shopRow) notFound();
  const shop = shopRow as Shop;
  const tabParam = param(sp, "tab");
  const tabs = ["overview", "ledger", "users", ...(shop.type === "own_business" ? ["subscription"] : []), ...(shop.type !== "depot" ? ["rules"] : [])];
  const tab = tabs.includes(tabParam ?? "") ? tabParam! : "overview";
  const { data: ledgerAll } = await supabase.from("shop_ledger_entries").select("amount_paisa").eq("shop_id", id);
  const due = ((ledgerAll ?? []) as { amount_paisa: number }[]).reduce((a, r) => a + Number(r.amount_paisa), 0);
  const { data: status } = await supabase.rpc("expiring_shops");
  // `expiring_shops` only lists the shops near or past expiry, so the fallback
  // has to say why a shop is shut when it is shut for another reason.
  const reported = ((status ?? []) as { shop_id: string; status: string }[]).find((s) => s.shop_id === id)?.status;
  const shopStatus = !shop.is_active ? "closed" : shop.paused_at ? "paused" : (reported ?? "active");

  let body: React.ReactNode = null;
  if (tab === "overview") {
    body = (
      <div className="grid gap-4 md:grid-cols-2">
        <Section title={tc("details")} actions={<EditShopButton shop={shop} />}>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="meta-label">{t("type")}</dt><dd>{tc(`shopType.${shop.type}`)}</dd></div>
            <div><dt className="meta-label">{t("code")}</dt><dd className="font-mono">{shop.code}</dd></div>
            <div><dt className="meta-label">{t("phone")}</dt><dd>{shop.phone ?? "—"}</dd></div>
            <div><dt className="meta-label">{tc("status")}</dt><dd><StatusBadge status={shopStatus} /></dd></div>
            <div className="col-span-2"><dt className="meta-label">{t("address")}</dt><dd>{shop.address ?? "—"}</dd></div>
            <div><dt className="meta-label">{t("openedOn")}</dt><dd>{formatDate(shop.created_at)}</dd></div>
            {shop.needs_opening && <div><dt className="meta-label">{t("openingFigures")}</dt><dd>{shop.opening_signed_at ? formatDate(shop.opening_signed_at) : t("openingWaiting")}</dd></div>}
            {shop.expires_at && <div><dt className="meta-label">{t("expiry")}</dt><dd>{formatDate(shop.expires_at)}</dd></div>}
          </dl>
        </Section>
        {shop.type !== "depot" && (
          <Section title={tl("balance")}>
            <p className="mb-4 figure-hero"><Money paisa={due} /></p>
            <div className="flex flex-wrap gap-2">
              <RecordPaymentButton shop={shop} />
              <AdjustmentButton shop={shop} />
              {!shop.opening_signed_at && <OpeningBalanceButton shop={shop} />}
              <Button variant="outline" asChild><Link href={`/invoices/new?shop=${shop.id}`}><FileText /> {ti("new")}</Link></Button>
            </div>
          </Section>
        )}
      </div>
    );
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
          <RecordPaymentButton shop={shop} />
          <PrintButton href={`/print/ledger/${id}?from=${from}&to=${to}`} label={tl("print")} />
        </div>
        {shop.type !== "depot" && <div className="mb-4"><OpenCharges rows={(charges ?? []) as OpenCharge[]} /></div>}
        <FilterBar pinned={<PeriodFilter from={from} to={to} />} keys={["type"]}>
          <SelectFilter label={tl("entryType")} paramName="type" value={type} allLabel={tc("all")}
            options={LEDGER_TYPES.map((v) => ({ value: v, label: tl(`type.${v}` as never) }))} />
        </FilterBar>
        <LedgerView rows={(rows ?? []) as LedgerRow[]} type={type} />
      </>
    );
  } else if (tab === "users") {
    const { data } = await supabase.from("profiles").select("user_id, display_name, username, role, is_active").eq("shop_id", id).order("role").order("display_name");
    body = <UsersPanel shopId={id} shopCode={shop.code} users={(data ?? []) as UserRow[]} roles={shop.type === "depot" ? ["depot_admin"] : ["shop_admin", "staff"]} />;
  } else if (tab === "subscription") {
    const [{ data }, pauses] = await Promise.all([
      supabase.from("subscription_renewals").select("id, plan, amount_paisa, period_from, period_to, created_at").eq("shop_id", id).order("created_at", { ascending: false }),
      rpc<Pause[]>("shop_pauses", { p_shop_id: id }),
    ]);
    const history = pauses ?? [];
    body = (
      <div className="grid gap-4 md:grid-cols-2">
        <Section title={t("renewTitle")}>
          <p className="mb-4 text-sm text-muted-foreground">{t("expiry")}: {shop.expires_at ? formatDate(shop.expires_at) : "—"} · <StatusBadge status={shopStatus} /></p>
          <RenewForm shop={shop} />
          <div className="mt-6">
            <PauseSubscription shop={shop} pausedSince={shop.paused_at} />
          </div>
        </Section>
        <Section title={t("pauseHistory")} bodyClassName="p-0">
          {history.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("pauseHistoryEmpty")}</p> : (
            <ul className="divide-y">
              {history.map((h) => (
                <li key={h.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm md:px-6">
                  <span className="flex min-w-0 flex-col">
                    <span className="wrap-break-word">
                      {h.resumed_at
                        ? t("pauseRow", { from: formatDate(h.paused_at), to: formatDate(h.resumed_at) })
                        : t("pauseRowOpen", { from: formatDate(h.paused_at) })}
                    </span>
                    {h.reason && <span className="text-xs text-muted-foreground wrap-break-word">{h.reason}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {h.resumed_at ? t("pauseDays", { days: h.days_credited ?? 0 }) : <StatusBadge status="paused" />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={t("history")} bodyClassName="p-0">
          {((data ?? []) as Renewal[]).length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("historyEmpty")}</p> : (
            <ul className="divide-y">
              {((data ?? []) as Renewal[]).map((r) => (
                <li key={r.id} className="flex justify-between px-4 py-2.5 text-sm md:px-6">
                  <span>{t(`plans.${r.plan}` as never)} · {t("periodRange", { from: formatDate(r.period_from), to: formatDate(r.period_to) })}</span>
                  <Money paisa={r.amount_paisa} />
                </li>
              ))}
            </ul>
          )}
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
      <PageHeader title={shop.name} description={`${tc(`shopType.${shop.type}`)} · ${shop.code}`} backHref="/shops" backLabel={t("title")} />
      {shop.type !== "depot" && tab !== "overview" && (
        <div className="mb-4 md:w-1/2"><StatCard label={tl("balance")} value={formatBDT(due)} /></div>
      )}
      <TabFilter value={tab} options={tabs.map((v) => ({ value: v, label: t(`tabs.${v}` as never) }))} />
      {body}
    </>
  );
}
