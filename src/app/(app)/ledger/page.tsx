import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { spanRange } from "@/lib/dates";
import { periodFromParams, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { PeriodFilter } from "@/components/app/filters";
import { PrintButton } from "@/components/app/print-button";
import { StatCard } from "@/components/app/stat-card";
import { LedgerView, type LedgerRow } from "@/components/app/ledger-view";
import { formatBDT } from "@/lib/money";

export default async function LedgerPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("ledger");
  const { from, to } = periodFromParams(await searchParams);
  const range = spanRange(from, to);
  const supabase = await db();
  const [{ data: rows }, { data: all }] = await Promise.all([
    supabase.rpc("shop_ledger", { p_shop_id: ctx.shop.id, p_from: range.from.toISOString(), p_to: range.to.toISOString() }),
    supabase.from("shop_ledger_entries").select("amount_paisa").eq("shop_id", ctx.shop.id),
  ]);
  const due = ((all ?? []) as { amount_paisa: number }[]).reduce((a, r) => a + Number(r.amount_paisa), 0);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<PrintButton href={`/print/ledger/${ctx.shop.id}?from=${from}&to=${to}`} label={t("print")} />} />
      <div className="mb-4 grid gap-3 md:grid-cols-[240px_1fr] md:items-end">
        <StatCard label={t("balance")} value={formatBDT(due)} tone={due > 0 ? "warning" : undefined} />
        <PeriodFilter from={from} to={to} />
      </div>
      <LedgerView rows={(rows ?? []) as LedgerRow[]} />
    </>
  );
}
