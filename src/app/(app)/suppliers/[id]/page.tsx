import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { periodFromParams, pick, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatCard } from "@/components/app/stat-card";
import { FilterBar, PeriodFilter, SelectFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import {
  EditSupplierButton, PaySupplierButton, SupplierAdjustmentButton, type Supplier,
} from "../supplier-forms";

type Entry = {
  id: string; entry_at: string; type: string; note: string | null; amount_paisa: number;
  due_date: string | null; balance_paisa: number; ref_table: string | null; ref_id: string | null;
};
type Ageing = {
  supplier_id: string; outstanding_paisa: number; not_due_paisa: number; d1_30_paisa: number;
  d31_60_paisa: number; d61_90_paisa: number; over_90_paisa: number; oldest_days: number;
};

const TYPES = ["purchase", "payment", "adjustment", "void", "return"];

const n = (v: unknown) => Number(v ?? 0);

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  if (ctx.shop.type === "partnership") redirect("/dashboard");
  const { id } = await params;
  const t = await getTranslations("suppliers");
  const tc = await getTranslations("common");
  const td = await getTranslations("dues");
  const sp = await searchParams;
  const { from, to } = periodFromParams(sp);
  const range = {
    from: new Date(`${from}T00:00:00+06:00`),
    to: new Date(`${to}T23:59:59.999+06:00`),
  };

  const supabase = await db();
  // RLS decides this, not the query: another shop's supplier simply is not there.
  const { data: supplier } = await supabase
    .from("suppliers")
    .select("id, name, phone, address, payment_terms_days, note, is_active")
    .eq("id", id)
    .maybeSingle();
  if (!supplier) notFound();

  const [{ data: entries }, ageing] = await Promise.all([
    supabase.rpc("supplier_ledger_view", { p_supplier_id: id, p_from: range.from.toISOString(), p_to: range.to.toISOString() }),
    rpc<Ageing[]>("supplier_dues_ageing", { p_shop_id: ctx.shop.id }),
  ]);
  const type = pick(sp, "type", TYPES);
  const rows = ((entries ?? []) as Entry[]).filter((r) => !type || r.type === type);
  const aged = (ageing ?? []).find((r) => r.supplier_id === id);
  const s = supplier as Supplier;

  const label = (r: Entry) => `${t(`type.${r.type}` as never)}${r.note ? ` · ${r.note}` : ""}`;
  const doc = (r: Entry) =>
    r.ref_table === "purchases" && r.ref_id ? (
      <Link href={`/purchases/${r.ref_id}`} className="text-xs underline decoration-line-strong underline-offset-4 hover:decoration-foreground print:hidden">
        {tc("open")}
      </Link>
    ) : null;

  return (
    <>
      <PageHeader
        title={s.name}
        backHref="/suppliers"
        backLabel={t("title")}
        description={[s.phone, s.address, s.payment_terms_days === null ? null : `${t("terms")}: ${s.payment_terms_days}`]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <EditSupplierButton shopId={ctx.shop.id} supplier={s} />
            <SupplierAdjustmentButton supplier={s} />
            <PaySupplierButton supplier={s} />
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard label={t("owed")} value={formatBDT(n(aged?.outstanding_paisa))}
          hint={aged && n(aged.oldest_days) > 0 ? td("oldest", { days: n(aged.oldest_days) }) : undefined}
          tone={aged && n(aged.d61_90_paisa) + n(aged.over_90_paisa) > 0 ? "warning" : undefined} />
        <StatCard label={td("notDue")} value={formatBDT(n(aged?.not_due_paisa))} />
        <StatCard label={td("d1_30")} value={formatBDT(n(aged?.d1_30_paisa))} />
        <StatCard label={td("over_90")} value={formatBDT(n(aged?.d61_90_paisa) + n(aged?.over_90_paisa))}
          tone={n(aged?.over_90_paisa) > 0 ? "danger" : undefined} />
      </div>

      {!s.is_active && <div className="mb-4"><Badge variant="muted">{t("inactive")}</Badge></div>}

      <FilterBar pinned={<PeriodFilter from={from} to={to} />} keys={["type"]} meta={tc("rows", { count: rows.length })}>
        <SelectFilter label={t("entryType")} paramName="type" value={type} allLabel={tc("all")}
          options={TYPES.map((v) => ({ value: v, label: t(`type.${v}` as never) }))} />
      </FilterBar>

      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        empty={<EmptyState title={type ? tc("noMatch") : t("ledgerEmpty")} />}
        mobile={(r) => ({
          title: label(r),
          subtitle: formatDateTime(r.entry_at),
          right: <Money paisa={n(r.amount_paisa)} signed />,
          rightSub: <span>{tc("balance")} <Money paisa={n(r.balance_paisa)} /></span>,
        })}
        columns={[
          { key: "when", header: tc("date"), cell: (r) => formatDateTime(r.entry_at) },
          { key: "what", header: tc("details"), cell: (r) => <span className="flex flex-wrap items-center gap-2">{label(r)}{doc(r)}</span> },
          { key: "due", header: td("dueOn", { date: "" }).trim(), cell: (r) => (r.due_date ? formatDate(r.due_date) : "—") },
          { key: "amt", header: tc("amount"), align: "right", cell: (r) => <Money paisa={n(r.amount_paisa)} signed /> },
          { key: "bal", header: tc("balance"), align: "right", cell: (r) => <Money paisa={n(r.balance_paisa)} className="font-semibold" /> },
        ]}
      />
    </>
  );
}
