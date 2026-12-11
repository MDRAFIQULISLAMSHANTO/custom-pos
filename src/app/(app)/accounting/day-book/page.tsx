import { getFormatter, getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { param, periodFromParams, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { PeriodFilter } from "@/components/app/filters";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { cn } from "@/lib/utils";

type Row = { happened_at: string; journal: string; direction: string; amount_paisa: number; kind: string; ref: string | null; party: string | null };
type Kind = "sale" | "due_collected" | "depot_payment_received" | "paid_to_depot" | "paid_to_supplier" | "expense" | "refund";
type Journal = "cash" | "bkash" | "nagad" | "rocket" | "bank";

export default async function DayBookPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("accounting");
  const format = await getFormatter();
  const sp = await searchParams;
  const { from, to } = periodFromParams(sp, "today");
  const shopId = (ctx.role === "depot_admin" && param(sp, "shop")) || ctx.shop.id;
  const supabase = await db();
  const { data } = await supabase.rpc("money_book", { p_shop_id: shopId, p_from: from, p_to: to });
  const rows = ((data ?? []) as Row[]).map((r) => ({ ...r, amount_paisa: Number(r.amount_paisa) }));
  const oneDay = from === to;

  const what = (r: Row) => t(`kind.${r.kind as Kind}`, { ref: r.ref ?? "", party: r.party ?? "" });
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
      <div className="mb-4">
        <PeriodFilter from={from} to={to} />
      </div>
      <DataList
        rows={rows}
        rowKey={(r) => `${r.kind}-${r.ref}-${r.happened_at}-${r.amount_paisa}`}
        empty={<EmptyState title={t("dayBookEmpty")} />}
        columns={[
          { key: "time", header: t("columns.time"), cell: when },
          { key: "what", header: t("columns.what"), cell: what },
          { key: "journal", header: t("columns.journal"), cell: (r) => t(`journal.${r.journal as Journal}`) },
          { key: "amount", header: t("columns.amount"), cell: amount, align: "right" },
        ]}
        mobile={(r) => ({ title: what(r), subtitle: `${when(r)} · ${t(`journal.${r.journal as Journal}`)}`, right: amount(r) })}
      />
    </>
  );
}
