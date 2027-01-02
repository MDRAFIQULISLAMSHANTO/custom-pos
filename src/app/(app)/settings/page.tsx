import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Download, KeyRound, Lock } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getCategories, getCompanies, getUnits, readAll } from "@/lib/data";
import { getDates } from "@/lib/server-dates";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { Facts, Section } from "@/components/app/card-section";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { TabFilter } from "@/components/app/filters";
import { Notice } from "@/components/app/notice";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DEMO_LOGINS } from "@/lib/demo-logins";
import { ApprovalPinRow, GlobalRules, PasswordRow } from "./settings-forms";
import { GoLive, PracticeActions, type DemoStatus } from "./demo-data";
import { AddGroupButton, GroupActions, type GroupKind, type ProductGroupRow } from "./product-groups";

const GLOBAL_RULES = [
  { key: "partnership_profit_share_pct", kind: "number" as const },
  { key: "partnership_billing_mode", kind: "choice" as const, options: ["after_sale", "on_arrival"] },
  { key: "expiry_grace_days", kind: "number" as const },
  { key: "own_business_prices_own_products", kind: "choice" as const, options: ["true", "false"] },
  { key: "default_reorder_level", kind: "number" as const },
  { key: "due_permanent_only", kind: "choice" as const, options: ["true", "false"] },
  { key: "incentive_mode", kind: "choice" as const, options: ["free_item"] },
  { key: "customer_returns_enabled", kind: "choice" as const, options: ["true", "false"] },
  { key: "staff_discount_enabled", kind: "choice" as const, options: ["false", "true"] },
  { key: "offline_mode", kind: "choice" as const, options: ["false", "true"] },
  { key: "depot_visibility_own_business", kind: "choice" as const, options: ["depot_products_only", "everything"] },
  { key: "cash_shift_required", kind: "choice" as const, options: ["false", "true"] },
  { key: "expenses_from_drawer", kind: "choice" as const, options: ["false", "true"] },
  { key: "cash_drawers", kind: "number" as const },
  { key: "opening_signoff_required", kind: "choice" as const, options: ["true", "false"] },
  { key: "idle_lock_minutes", kind: "number" as const },
  { key: "session_timeout_minutes", kind: "number" as const },
];

const KINDS: GroupKind[] = ["companies", "categories", "units"];
const TABS = ["lists", "rules", "practice", "live"] as const;

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("settings");
  const sp = await searchParams;
  const supabase = await db();

  const account = (
    <>
      <Section id="pin" title={t("pinTitle")}><ApprovalPinRow isSet={ctx.hasApprovalPin} /></Section>
      <Section id="password" title={t("passwordTitle")}><PasswordRow /></Section>
    </>
  );

  if (ctx.role === "shop_admin") {
    const ts = await getTranslations("shops");
    const tc = await getTranslations("common");
    const { formatDate } = await getDates();
    const { data } = await supabase.from("shops").select("created_at").eq("id", ctx.shop.id).maybeSingle<{ created_at: string }>();
    return (
      <>
        <PageHeader title={t("title")} />
        <div className="flex flex-col gap-4">
          {/* Feedback 9: the shop sees when it opened and when its subscription ends. */}
          <Section id="shop" title={t("shopTitle")}>
            <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
              {[
                [ts("name"), ctx.shop.name],
                [ts("type"), tc(`shopType.${ctx.shop.type}`)],
                [ts("openedOn"), data ? formatDate(data.created_at) : "—"],
                [ts("expiry"), ctx.shop.expiresAt ? formatDate(ctx.shop.expiresAt) : ts("noExpiry")],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-display font-medium">{value}</dd></div>
              ))}
            </dl>
          </Section>
          {account}
        </div>
      </>
    );
  }

  const tab = TABS.find((v) => v === param(sp, "tab")) ?? "lists";
  const kind = KINDS.find((v) => v === param(sp, "list")) ?? "companies";
  let body;
  if (tab === "lists") {
    const key = { companies: "company_id", categories: "category_id", units: "unit" }[kind];
    const [list, filed] = await Promise.all([
      { companies: getCompanies, categories: getCategories, units: getUnits }[kind](),
      // Every product the depot can see: the shops' own ones are filed in the same lists.
      readAll<Record<string, string | null>>((a, b) => supabase.from("products").select(`id, ${key}`).order("id").range(a, b)),
    ]);
    const used = new Map<string | null, number>();
    for (const p of filed) used.set(p[key] ?? null, (used.get(p[key] ?? null) ?? 0) + 1);
    const rows: ProductGroupRow[] = list
      .map((g) => ({ ...g, products: used.get(kind === "units" ? g.name : g.id) ?? 0 }))
      .sort((a, b) => Number(b.is_active) - Number(a.is_active));
    const name = (r: ProductGroupRow) => (
      <span className="inline-flex flex-wrap items-center gap-2">{r.name}{!r.is_active && <Badge variant="muted">{t(`${kind}.inactive`)}</Badge>}</span>
    );
    body = (
      <section aria-label={t(`${kind}.title`)} className="card-surface overflow-hidden [&>.card-surface]:rounded-none [&>.card-surface]:border-0 [&_.list-table]:pt-0">
        <div className="flex flex-col gap-3 px-4 pt-4 pb-3 md:px-6 md:pt-6 md:pb-4">
          <nav aria-label={t("tab.lists")} className="flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <Link key={k} href={`/settings?list=${k}`} scroll={false} aria-current={k === kind ? "page" : undefined}
                className={cn("flex h-11 items-center rounded-full border border-line-strong px-4 font-display text-sm font-medium transition-colors hover:bg-muted", k === kind && "border-primary bg-primary-soft")}>
                {t(`${k}.title`)}
              </Link>
            ))}
          </nav>
          <p className="text-sm text-muted-foreground">{t(`${kind}.body`)}</p>
        </div>
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          sp={sp}
          empty={<EmptyState title={t(`${kind}.empty`)} />}
          mobile={(r) => ({ title: name(r), subtitle: t(`${kind}.products`, { count: r.products }), rightSub: <GroupActions kind={kind} row={r} /> })}
          columns={[
            { key: "name", header: t(`${kind}.column`), sort: (r) => r.name, cell: name },
            { key: "products", header: t("listActions.productsUsing"), align: "right", sort: (r) => r.products, cell: (r) => r.products },
            { key: "actions", header: "", align: "right", cell: (r) => <GroupActions kind={kind} row={r} /> },
          ]}
        />
      </section>
    );
  } else if (tab === "rules") {
    const { data } = await supabase.from("business_rules").select("key, value").is("shop_id", null);
    const values = Object.fromEntries(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
    body = (
      <div className="flex flex-col gap-4">
        <Section id="rules" title={t("rulesTitle")}>
          <p className="-mt-2 mb-4 text-sm text-muted-foreground">{t("rulesBody")}</p>
          <GlobalRules defs={GLOBAL_RULES} values={values} />
        </Section>
        {account}
      </div>
    );
  } else {
    const tc = await getTranslations("common");
    const { data } = await supabase.rpc("demo_status");
    const status = data as DemoStatus | null;
    const live = status ? !status.demo_mode : false;
    body = !status ? null : tab === "practice" ? (
      <>
        <Facts items={[
          { label: t("demo.youAreIn"), value: live ? t("demo.realRecords") : t("demo.practiceCopy") },
          { label: t("demo.shops"), value: status.shops },
          { label: t("demo.products"), value: status.products },
          { label: t("demo.sales"), value: status.sales },
        ]} />
        {live ? <Notice tone="neutral">{t("live.isLive")}</Notice> : (
          <Section id="demo-data" title={t("demo.changeTitle")}>
            <p className="-mt-2 mb-4 text-sm text-muted-foreground">{t("demo.changeBody")}</p>
            <PracticeActions empty={status.shops === 0 && status.products === 0} />
          </Section>
        )}
        {!live && status.shops > 0 && (
          <Section id="demo-logins" title={t("demo.logins")} className="mt-4">
            <p className="-mt-2 mb-4 text-sm text-muted-foreground">{t("demo.loginsBody")}</p>
            <DataList
              rows={DEMO_LOGINS}
              rowKey={(r) => `${r.code}-${r.login}`}
              columns={[
                { key: "shop", header: tc("shop"), cell: (r) => r.shop },
                { key: "role", header: t("demo.role"), cell: (r) => tc(`role.${r.role}`) },
                { key: "code", header: t("demo.shopCode"), cell: (r) => (r.role === "staff" ? r.code : "—") },
                { key: "login", header: t("demo.login"), cell: (r) => r.login },
                { key: "secret", header: t("demo.secret"), cell: (r) => r.secret },
                { key: "pin", header: t("demo.approvalPin"), cell: (r) => r.approvalPin ?? "—" },
              ]}
              mobile={(r) => ({
                title: r.login,
                subtitle: [r.shop, tc(`role.${r.role}`), r.role === "staff" ? `${t("demo.shopCode")}: ${r.code}` : `${t("demo.approvalPin")}: ${r.approvalPin}`].join(" · "),
                right: r.secret,
              })}
            />
          </Section>
        )}
      </>
    ) : live ? <Notice tone="neutral">{t("live.isLive")}</Notice> : (
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Section id="go-live" title={t("live.stepsTitle")}>
          <ol className="mb-5 divide-y">
            {([
              [KeyRound, "stepPassword", "/settings?tab=rules#password"],
              [Download, "stepSave", "/products"],
              [Lock, "stepPin", null],
            ] as const).map(([Icon, step, href]) => (
              <li key={step} className="flex items-center gap-3 py-4 first:pt-0">
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-medium">{t(`live.${step}`)}</p>
                  <p className="text-sm text-muted-foreground">{t(`live.${step}Body`)}</p>
                </div>
                {href && <Link href={href} className="text-action">{t("live.open")}</Link>}
              </li>
            ))}
          </ol>
          <GoLive />
        </Section>
        <Section title={t("live.changesTitle")}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="rounded-l-lg bg-surface px-3 py-2.5 font-display font-medium">{t("live.records")}</th><th className="rounded-r-lg bg-surface px-3 py-2.5 font-display font-medium">{t("live.happens")}</th></tr></thead>
            <tbody className="divide-y">
              {([["shopsBills", 0], ["stock", 0], ["money", 0], ["shopLogins", 0], ["lists", 1], ["rules", 1], ["depotLogins", 1]] as const).map(([row, kept]) => (
                <tr key={row}><td className="px-3 py-2.5">{t(`live.${row}`)}</td><td className="px-3 py-2.5"><Badge variant={kept ? "success" : "danger"}>{kept ? t("live.kept") : t("live.deleted")}</Badge></td></tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={{ lists: t("listsBody"), rules: t("rulesDescription"), practice: t("practiceBody"), live: t("liveBody") }[tab]}
        actions={tab === "lists" ? <AddGroupButton key={kind} kind={kind} /> : undefined}
      />
      <TabFilter label={t("tabsLabel")} value={tab} options={TABS.map((v) => ({ value: v, label: t(`tab.${v}`) }))} />
      {body}
    </>
  );
}
