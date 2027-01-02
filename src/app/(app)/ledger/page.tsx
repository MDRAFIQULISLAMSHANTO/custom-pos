import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { spanRange } from "@/lib/dates";
import { periodFromParams, pick, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { FilterBar, PeriodFilter, SelectFilter } from "@/components/app/filters";
import { PrintButton } from "@/components/app/print-button";
import { LEDGER_TYPES, LedgerSums, LedgerView, type LedgerRow } from "@/components/app/ledger-view";

export default async function LedgerPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("ledger");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const { from, to } = periodFromParams(sp);
  const type = pick(sp, "type", LEDGER_TYPES);
  const range = spanRange(from, to);
  const supabase = await db();
  const { data } = await supabase.rpc("shop_ledger", { p_shop_id: ctx.shop.id, p_from: range.from.toISOString(), p_to: range.to.toISOString() });
  const rows = (data ?? []) as LedgerRow[];
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<PrintButton href={`/print/ledger/${ctx.shop.id}?from=${from}&to=${to}`} label={t("print")} />} />
      <LedgerSums rows={rows} />
      <FilterBar pinned={<PeriodFilter from={from} to={to} />} keys={["type"]}>
        <SelectFilter label={t("entryType")} paramName="type" value={type} allLabel={tc("all")}
          options={LEDGER_TYPES.map((v) => ({ value: v, label: t(`type.${v}` as never) }))} />
      </FilterBar>
      <LedgerView rows={rows} type={type} />
      <p className="mt-3 px-1 text-sm text-muted-foreground">{t("goodsNote")}</p>
    </>
  );
}
