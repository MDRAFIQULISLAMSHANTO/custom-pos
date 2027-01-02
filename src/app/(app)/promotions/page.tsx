import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { param, searchTerm, type SearchParams } from "@/lib/params";
import { todayDhaka } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { formatBDT } from "@/lib/money";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, TabFilter } from "@/components/app/filters";
import { PromoActiveButton, PromoFormButton, type Campaign } from "./promo-form";

export async function generateMetadata() {
  const t = await getTranslations("promotions");
  return { title: t("title") };
}

type Row = Omit<Campaign, "shopIds" | "categoryIds"> & {
  promo_campaign_shops: { shop_id: string }[];
  promo_campaign_categories: { category_id: string }[];
};
type Usage = { campaign_id: string; uses: number; discount_paisa: number };
type State = "running" | "scheduled" | "paused" | "ended" | "used_up";

/**
 * Promo campaigns: a code the cashier types at Sell for a discount. The depot
 * runs them for any or all shops, an own-business shop for itself; a
 * partnership shop sees the depot's campaigns that run at its counter.
 */
export default async function PromotionsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("promotions");
  const { formatDate } = await getDates();
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const view = param(sp, "view") === "stopped" ? "stopped" : param(sp, "view") === "all" ? "all" : "live";
  const isDepot = ctx.role === "depot_admin";
  const supabase = await db();
  const [{ data }, usage, { data: cats }, { data: shopRows }] = await Promise.all([
    supabase
      .from("promo_campaigns")
      .select("id, owner_shop_id, name, code, kind, percent, amount_paisa, max_discount_paisa, min_bill_paisa, all_shops, starts_on, ends_on, max_uses, once_per_customer, is_active, promo_campaign_shops(shop_id), promo_campaign_categories(category_id)")
      .order("created_at", { ascending: false })
      .limit(500),
    rpc<Usage[]>("promo_usage"),
    supabase.from("categories").select("id, name, is_active").order("name"),
    isDepot
      ? supabase.from("shops").select("id, name, type, is_active").neq("type", "depot").order("name")
      : Promise.resolve({ data: [] as { id: string; name: string; type: string; is_active: boolean }[] }),
  ]);

  const today = todayDhaka();
  const used = new Map((usage ?? []).map((u) => [u.campaign_id, u]));
  const categoryName = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const shopName = new Map((shopRows ?? []).map((s) => [s.id, s.name]));
  const all = ((data ?? []) as unknown as Row[]).map((r) => {
    const uses = Number(used.get(r.id)?.uses ?? 0);
    const state: State = !r.is_active ? "paused"
      : r.ends_on !== null && r.ends_on < today ? "ended"
      : r.max_uses !== null && uses >= r.max_uses ? "used_up"
      : r.starts_on > today ? "scheduled"
      : "running";
    const campaign: Campaign = {
      ...r,
      shopIds: r.promo_campaign_shops.map((s) => s.shop_id),
      categoryIds: r.promo_campaign_categories.map((c) => c.category_id),
    };
    return { ...campaign, uses, given: Number(used.get(r.id)?.discount_paisa ?? 0), state };
  });
  type Item = (typeof all)[number];

  const q = searchTerm(sp).toLowerCase();
  const live = (c: Item) => c.state === "running" || c.state === "scheduled";
  const rows = all
    .filter((c) => view === "all" || (view === "live" ? live(c) : !live(c)))
    .filter((c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));

  // Who may run campaigns here: the depot, or an own-business shop for itself.
  const ownerShopId = isDepot ? ctx.depot.id : ctx.shop.id;
  const canCreate = isDepot || (ctx.shop.type === "own_business" && ctx.shop.status === "active");
  const canEdit = (c: Item) => (isDepot ? c.owner_shop_id === ctx.depot.id : canCreate && c.owner_shop_id === ctx.shop.id);
  const shops = (shopRows ?? []).filter((s) => s.is_active).map((s) => ({ id: s.id, name: s.name }));
  const categories = (cats ?? []).filter((c) => c.is_active).map((c) => ({ id: c.id, name: c.name }));
  const newButton = canCreate ? <PromoFormButton ownerShopId={ownerShopId} isDepot={isDepot} shops={shops} categories={categories} /> : undefined;

  const discount = (c: Item) => c.kind === "percent"
    ? `${t("percentOff", { percent: c.percent ?? 0 })}${c.max_discount_paisa ? ` · ${t("upTo", { amount: formatBDT(c.max_discount_paisa) })}` : ""}`
    : t("amountOffShort", { amount: formatBDT(c.amount_paisa ?? 0) });
  const rules = (c: Item) => [
    c.categoryIds.length ? c.categoryIds.map((id) => categoryName.get(id) ?? "—").join(", ") : t("wholeBill"),
    c.min_bill_paisa ? t("fromBill", { amount: formatBDT(c.min_bill_paisa) }) : null,
    c.once_per_customer ? t("oncePerCustomerShort") : null,
  ].filter(Boolean).join(" · ");
  const where = (c: Item) => {
    if (c.owner_shop_id !== ctx.depot.id) return isDepot ? (shopName.get(c.owner_shop_id) ?? "—") : t("thisShop");
    if (!isDepot) return t("fromDepot");
    return c.all_shops ? t("allShops") : c.shopIds.map((id) => shopName.get(id) ?? "—").join(", ");
  };
  const dates = (c: Item) => (c.ends_on ? t("dateRange", { from: formatDate(c.starts_on), to: formatDate(c.ends_on) }) : t("fromDate", { from: formatDate(c.starts_on) }));
  const uses = (c: Item) => (c.max_uses ? t("usesOf", { count: c.uses, max: c.max_uses }) : t("uses", { count: c.uses }));
  const actions = (c: Item) => canEdit(c) ? (
    <span className="flex justify-end gap-1">
      <PromoFormButton ownerShopId={ownerShopId} isDepot={isDepot} shops={shops} categories={categories} campaign={c} />
      {c.state !== "ended" && <PromoActiveButton id={c.id} code={c.code} active={c.is_active} />}
    </span>
  ) : null;
  const description = isDepot ? t("descriptionDepot") : ctx.shop.type === "own_business" ? t("descriptionShop") : t("descriptionPartnership");

  return (
    <>
      <PageHeader title={t("title")} description={description} actions={newButton} />
      <TabFilter
        paramName="view"
        value={view}
        options={[{ value: "live", label: t("live") }, { value: "stopped", label: t("stopped") }, { value: "all", label: tc("all") }]}
      />
      <FilterBar search={t("searchPlaceholder")} meta={tc("rows", { count: rows.length })} />
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(c) => c.id}
        empty={q ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={view === "live" ? t("emptyLive") : t("empty")} action={newButton} />}
        mobile={(c) => ({
          title: <span className="flex flex-wrap items-center gap-2"><span className="font-mono tracking-wider">{c.code}</span><StatusBadge status={`promo_${c.state}`} /></span>,
          subtitle: <span className="flex flex-col gap-0.5"><span className="wrap-break-word">{c.name}</span><span>{discount(c)}</span><span>{rules(c)}</span><span>{where(c)} · {dates(c)}</span><span>{uses(c)}</span></span>,
          right: <Money paisa={c.given} />,
          rightSub: actions(c),
        })}
        columns={[
          { key: "code", header: t("offer"), sort: (c) => c.name, cell: (c) => <span className="flex flex-col"><span className="font-display font-medium">{c.name}</span><span className="font-mono text-xs tracking-wider text-muted-foreground">{c.code}</span></span> },
          { key: "discount", header: t("discount"), cell: (c) => <span className="flex flex-col"><span>{discount(c)}</span><span className="text-xs text-muted-foreground">{rules(c)}</span></span> },
          { key: "where", header: t("shops"), cell: (c) => <span className="text-sm">{where(c)}</span> },
          { key: "dates", header: t("dates"), sort: (c) => c.starts_on, cell: dates },
          { key: "uses", header: t("usesCol"), align: "right", sort: (c) => c.uses, cell: uses },
          { key: "given", header: t("given"), align: "right", sort: (c) => c.given, className: "hidden xl:table-cell", cell: (c) => <Money paisa={c.given} /> },
          { key: "status", header: tc("status"), sort: (c) => c.state, cell: (c) => <StatusBadge status={`promo_${c.state}`} /> },
          { key: "actions", header: "", align: "right", cell: actions },
        ]}
      />
    </>
  );
}
