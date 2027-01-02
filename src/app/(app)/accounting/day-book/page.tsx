import { getFormatter, getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getShops } from "@/lib/data";
import { param, periodFromParams, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { FilterBar, PeriodFilter, SelectFilter, ShopFilter } from "@/components/app/filters";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { cn } from "@/lib/utils";

type Row = { happened_at: string; journal: string; direction: string; amount_paisa: number; kind: string; ref: string | null; party: string | null };
type Kind = "sale" | "due_collected" | "depot_payment_received" | "paid_to_depot" | "paid_to_supplier" | "expense" | "refund";
type Journal = "cash" | "bkash" | "nagad" | "rocket" | "bank";

const JOURNALS = ["cash", "bkash", "nagad", "rocket", "bank"];

export default async function DayBookPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("accounting");
  const tc = await getTranslations("common");
  const format = await getFormatter();
  const sp = await searchParams;
  const { from, to } = periodFromParams(sp);
  const shopId = (ctx.role === "depot_admin" && param(sp, "shop")) || ctx.shop.id;
  const supabase = await db();
  const isDepot = ctx.role === "depot_admin";
  const [{ data }, shops] = await Promise.all([
    supabase.rpc("money_book", { p_shop_id: shopId, p_from: from, p_to: to }),
    isDepot ? getShops() : [],
  ]);
  const all = ((data ?? []) as Row[]).map((r) => ({ ...r, amount_paisa: Number(r.amount_paisa) }));
  const oneDay = from === to;
  const journal = pick(sp, "journal", JOURNALS);
  const direction = pick(sp, "direction", ["in", "out"]);
  const q = searchTerm(sp).toLowerCase();

  const what = (r: Row) => t(`kind.${r.kind as Kind}`, { ref: r.ref ?? "", party: r.party ?? "" });
  const rows = all.filter((r) => (!journal || r.journal === journal) && (!direction || r.direction === direction) && (!q || what(r).toLowerCase().includes(q)));
  const net = rows.reduce((a, r) => a + (r.direction === "in" ? r.amount_paisa : -r.amount_paisa), 0);
  const when = (r: Row) =>
    format.dateTime(new Date(r.happened_at), oneDay ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const amount = (r: Row) => (
    <Money
      paisa={r.direction === "in" ? r.amount_paisa : -r.amount_paisa}
      signed
      className={cn("font-semibold", r.direction === "in" && "text-success-text")}
    />
  );

  return (
    <>
      <PageHeader title={t("dayBook")} description={t("dayBookDescription")} backHref="/accounting" backLabel={t("title")} />
      <FilterBar
        search={t("searchPlaceholder")}
        pinned={<PeriodFilter from={from} to={to} />}
        keys={["journal", "direction"]}
        meta={tc("rows", { count: rows.length })}
      >
        {isDepot && <ShopFilter shops={shops} value={shopId} allowAll={false} />}
        <SelectFilter label={t("columns.journal")} paramName="journal" value={journal} allLabel={tc("all")}
          options={JOURNALS.map((v) => ({ value: v, label: t(`journal.${v as Journal}`) }))} />
        <SelectFilter label={t("direction")} paramName="direction" value={direction} allLabel={tc("all")}
          options={[{ value: "in", label: t("moneyIn") }, { value: "out", label: t("moneyOut") }]} />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => `${r.kind}-${r.ref}-${r.happened_at}-${r.amount_paisa}`}
        empty={<EmptyState title={all.length ? tc("noMatch") : t("dayBookEmpty")} />}
        footer={<span className="flex justify-between"><span>{t("leftOver")}</span><Money paisa={net} signed /></span>}
        columns={[
          { key: "time", header: t("columns.time"), sort: (r) => r.happened_at, className: "whitespace-nowrap", cell: when },
          { key: "what", header: t("columns.what"), sort: what, cell: what },
          { key: "journal", header: t("columns.journal"), sort: (r) => r.journal, cell: (r) => t(`journal.${r.journal as Journal}`) },
          { key: "amount", header: t("columns.amount"), sort: (r) => (r.direction === "in" ? r.amount_paisa : -r.amount_paisa), cell: amount, align: "right" },
        ]}
        mobile={(r) => ({ title: what(r), subtitle: `${when(r)} · ${t(`journal.${r.journal as Journal}`)}`, right: amount(r) })}
      />
    </>
  );
}
