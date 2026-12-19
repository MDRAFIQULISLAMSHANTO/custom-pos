import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { formatBDT } from "@/lib/money";
import { periodFromParams, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, PeriodFilter, SelectFilter } from "@/components/app/filters";
import { ExpenseButton, VoidExpenseButton, type Expense } from "./expense-form";

export default async function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("expenses");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const { from, to } = periodFromParams(sp);
  const supabase = await db();
  const { data } = await supabase.from("expenses").select("id, category, amount_paisa, spent_on, note").eq("shop_id", ctx.shop.id)
    .is("voided_at", null).gte("spent_on", from).lte("spent_on", to).order("spent_on", { ascending: false });
  const all = (data ?? []) as Expense[];
  const categories = [...new Set(all.map((r) => r.category))].sort((a, b) => a.localeCompare(b));
  const category = pick(sp, "category", categories);
  const q = searchTerm(sp).toLowerCase();
  const rows = all.filter((r) => (!category || r.category === category) && (!q || `${r.category} ${r.note ?? ""}`.toLowerCase().includes(q)));
  const total = rows.reduce((a, r) => a + r.amount_paisa, 0);
  return (
    <>
      <PageHeader title={t("title")} description={`${t("description")} · ${t("total")} ${formatBDT(total)}`} actions={<ExpenseButton shopId={ctx.shop.id} />} />
      <FilterBar search={t("searchPlaceholder")} pinned={<PeriodFilter from={from} to={to} />} keys={["category"]} meta={tc("rows", { count: rows.length })}>
        <SelectFilter label={t("category")} paramName="category" value={category} allLabel={t("allCategories")}
          options={categories.map((c) => ({ value: c, label: c }))} />
      </FilterBar>
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        empty={all.length ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={<ExpenseButton shopId={ctx.shop.id} />} />}
        footer={<span className="flex justify-between"><span>{t("total")}</span><Money paisa={total} /></span>}
        mobile={(r) => ({ title: r.category, subtitle: `${formatDate(r.spent_on)}${r.note ? ` · ${r.note}` : ""}`, right: <Money paisa={r.amount_paisa} />, rightSub: <ExpenseButton shopId={ctx.shop.id} expense={r} compact /> })}
        columns={[
          { key: "date", header: t("spentOn"), cell: (r) => formatDate(r.spent_on) },
          { key: "cat", header: t("category"), cell: (r) => r.category },
          { key: "note", header: tc("note"), cell: (r) => r.note ?? "" },
          { key: "amount", header: tc("amount"), align: "right", cell: (r) => <Money paisa={r.amount_paisa} /> },
          { key: "act", header: "", align: "right", cell: (r) => <span className="inline-flex gap-1"><ExpenseButton shopId={ctx.shop.id} expense={r} compact /><VoidExpenseButton id={r.id} /></span> },
        ]}
      />
    </>
  );
}
