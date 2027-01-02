import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getRule, readAll } from "@/lib/data";
import { todayDhaka } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { formatBDT, toTakaInput } from "@/lib/money";
import { CalendarClock, HandCoins, Wallet } from "@/components/icons";
import { periodFromParams, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { PrintExportMenu } from "@/components/app/print-export-menu";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { FilterBar, PeriodFilter, SelectFilter } from "@/components/app/filters";
import { ExpenseButton, VoidExpenseButton, type Expense } from "./expense-form";

export default async function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("expenses");
  const { formatDate } = await getDates();
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const { from, to } = periodFromParams(sp);
  const supabase = await db();
  const today = todayDhaka();
  const [all, { data: now }, fromDrawer, shiftsOn] = await Promise.all([
    readAll<Expense>((a, b) => supabase.from("expenses").select("id, category, amount_paisa, spent_on, note, shift_id").eq("shop_id", ctx.shop.id)
      .is("voided_at", null).gte("spent_on", from).lte("spent_on", to).order("spent_on", { ascending: false }).order("id").range(a, b)),
    supabase.from("expenses").select("amount_paisa").eq("shop_id", ctx.shop.id).is("voided_at", null).eq("spent_on", today),
    getRule<boolean>("expenses_from_drawer", ctx.shop.id),
    getRule<boolean>("cash_shift_required", ctx.shop.id),
  ]);
  const drawer = Boolean(fromDrawer && shiftsOn);
  const categories = [...new Set(all.map((r) => r.category))].sort((a, b) => a.localeCompare(b));
  const category = pick(sp, "category", categories);
  const q = searchTerm(sp).toLowerCase();
  const rows = all.filter((r) => (!category || r.category === category) && (!q || `${r.category} ${r.note ?? ""}`.toLowerCase().includes(q)));
  const total = rows.reduce((a, r) => a + r.amount_paisa, 0);
  const sumOf = (list: { amount_paisa: number }[]) => list.reduce((a, r) => a + Number(r.amount_paisa), 0);
  const paidByDrawer = all.filter((r) => r.shift_id);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={
        <>
          <PrintExportMenu filename={`expenses-${from}-${to}.csv`} rows={[["date", "what", "category", "amount", "from_drawer"],
            ...rows.map((r) => [r.spent_on, r.note, r.category, toTakaInput(r.amount_paisa), r.shift_id ? "yes" : "no"])]} />
          <ExpenseButton shopId={ctx.shop.id} drawer={drawer} />
        </>
      } />
      <div className="mb-4 grid gap-3 sm:grid-cols-3 md:gap-4">
        <StatCard icon={Wallet} label={t("total")} value={formatBDT(sumOf(all))} hint={tc("rangeDates", { from: formatDate(from), to: formatDate(to) })} />
        {(drawer || paidByDrawer.length > 0) && <StatCard icon={HandCoins} label={t("fromDrawer")} value={formatBDT(sumOf(paidByDrawer))} hint={t("drawerCardHint")} />}
        <StatCard icon={CalendarClock} label={tc("today")} value={formatBDT(sumOf(now ?? []))} hint={formatDate(today)} />
      </div>
      <FilterBar search={t("searchPlaceholder")} pinned={<PeriodFilter from={from} to={to} />} keys={["category"]} meta={tc("rows", { count: rows.length })}>
        <SelectFilter label={t("category")} paramName="category" value={category} allLabel={t("allCategories")}
          options={categories.map((c) => ({ value: c, label: c }))} />
      </FilterBar>
      <DataList
        sp={sp}
        printAll
        rows={rows}
        rowKey={(r) => r.id}
        empty={all.length ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={<ExpenseButton shopId={ctx.shop.id} drawer={drawer} />} />}
        footer={<span className="flex justify-between"><span>{t("total")}</span><Money paisa={total} /></span>}
        mobile={(r) => ({ title: r.note || r.category, subtitle: `${formatDate(r.spent_on)}${r.note ? ` · ${r.category}` : ""}${r.shift_id ? ` · ${t("drawerShort")}` : ""}`, right: <Money paisa={r.amount_paisa} />, rightSub: <ExpenseButton shopId={ctx.shop.id} expense={r} compact drawer={drawer} /> })}
        columns={[
          { key: "date", header: t("spentOn"), sort: (r) => r.spent_on, className: "whitespace-nowrap", cell: (r) => formatDate(r.spent_on) },
          { key: "what", header: t("what"), sort: (r) => r.note, cell: (r) => r.note || "—" },
          { key: "cat", header: t("category"), sort: (r) => r.category, cell: (r) => r.category },
          ...(drawer || paidByDrawer.length > 0 ? [{ key: "from", header: t("paidFrom"), sort: (r: Expense) => (r.shift_id ? 0 : 1), cell: (r: Expense) => (r.shift_id ? <Badge variant="info">{t("drawerShort")}</Badge> : "—") }] : []),
          { key: "amount", header: tc("amount"), align: "right", sort: (r) => r.amount_paisa, cell: (r) => <Money paisa={r.amount_paisa} /> },
          { key: "act", header: "", align: "right", cell: (r) => <span className="inline-flex gap-1"><ExpenseButton shopId={ctx.shop.id} expense={r} compact drawer={drawer} /><VoidExpenseButton id={r.id} /></span> },
        ]}
      />
    </>
  );
}
