import { getTranslations } from "next-intl/server";
import { requireRole, isAdmin } from "@/lib/session";
import { rpc } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { todayDhaka } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { Section, Toolbar } from "@/components/app/card-section";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { TabFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { ShiftPanel } from "@/components/app/shift-panel";
import type { CashDrawers } from "@/lib/types";
import { CashCloseForm, DateParam, StatementRow } from "./cash-forms";

type MyClose = { id: string; business_date: string; counted_cash_paisa: number; submitted_at: string };
type ReportRow = { staff_id: string; staff_name: string; closed: boolean; counted_cash_paisa: number | null; expected_cash_paisa: number; difference_paisa: number | null; submitted_at: string | null };
type MyShift = { id: string; drawer_no: number; opened_at: string; closed_at: string; opening_cash_paisa: number; counted_cash_paisa: number };
type ShiftRow = {
  id: string; drawer_no: number; staff_name: string | null; opened_at: string; closed_at: string | null;
  opening_cash_paisa: number; counted_cash_paisa: number | null; expected_cash_paisa: number; difference_paisa: number | null; expenses_paisa: number;
};
type StmtRow = { method: string; app_total_paisa: number; statement_total_paisa: number | null; difference_paisa: number | null };

export default async function CashPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("cash");
  const { formatDateTime, formatDate } = await getDates();
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const admin = isAdmin(ctx);
  const tabParam = param(sp, "tab");
  const tab = admin && (tabParam === "report" || tabParam === "statement") ? tabParam : "close";
  const date = param(sp, "date") ?? todayDhaka();
  const tabs = admin ? (
    <TabFilter value={tab} options={[{ value: "close", label: t("tabClose") }, { value: "report", label: t("tabReport") }, { value: "statement", label: t("tabStatement") }]} />
  ) : null;

  if (tab === "report") {
    const [closes, shiftRows] = await Promise.all([
      rpc<ReportRow[]>("cash_close_report", { p_shop_id: ctx.shop.id, p_date: date }),
      rpc<ShiftRow[]>("shift_report", { p_shop_id: ctx.shop.id, p_date: date }),
    ]);
    const shifts = shiftRows ?? [];
    // With shifts, a close per person says nothing more, unless someone closed the day that way.
    const usesShifts = shifts.length > 0;
    const paidOut = shifts.some((r) => Number(r.expenses_paisa) > 0);
    const rows = (closes ?? []).filter((r) => !usesShifts || r.closed);
    return (
      <>
        <PageHeader title={t("title")} />
        {tabs}
        <Toolbar meta={tc("rows", { count: usesShifts ? shifts.length : rows.length })}>
          <DateParam value={date} />
        </Toolbar>
        {usesShifts && (
          <DataList
            rows={shifts}
            rowKey={(r) => r.id}
            empty={<EmptyState title={t("shiftsEmpty")} />}
            mobile={(r) => ({
              title: `${r.staff_name ?? "—"} · ${t("drawer", { no: r.drawer_no })}`,
              subtitle: `${t("openingShort")} ${formatBDT(r.opening_cash_paisa)}${r.closed_at ? ` · ${t("counted")} ${formatBDT(r.counted_cash_paisa ?? 0)}` : ""}`,
              right: r.closed_at ? <Money paisa={r.difference_paisa} signed /> : <Badge variant="info">{t("shiftOpen")}</Badge>,
              rightSub: <span>{Number(r.expenses_paisa) > 0 && <>{t("expenses")} <Money paisa={r.expenses_paisa} /> · </>}{t("expected")} <Money paisa={r.expected_cash_paisa} /></span>,
            })}
            columns={[
              { key: "staff", header: t("staff"), cell: (r) => r.staff_name ?? "—" },
              { key: "drawer", header: t("drawerLabel"), cell: (r) => r.drawer_no },
              { key: "from", header: t("startedAt"), cell: (r) => formatDateTime(r.opened_at) },
              { key: "to", header: t("closedAt"), cell: (r) => (r.closed_at ? formatDateTime(r.closed_at) : <Badge variant="info">{t("shiftOpen")}</Badge>) },
              { key: "opening", header: t("openingShort"), align: "right", cell: (r) => <Money paisa={r.opening_cash_paisa} /> },
              ...(paidOut ? [{ key: "expenses", header: t("expenses"), align: "right" as const, cell: (r: ShiftRow) => <Money paisa={r.expenses_paisa} /> }] : []),
              { key: "expected", header: t("expected"), align: "right", cell: (r) => <Money paisa={r.expected_cash_paisa} /> },
              { key: "counted", header: t("counted"), align: "right", cell: (r) => <Money paisa={r.counted_cash_paisa} /> },
              { key: "diff", header: t("difference"), align: "right", cell: (r) => (r.closed_at ? <Money paisa={r.difference_paisa} signed className="font-semibold" /> : "—") },
            ]}
          />
        )}
        {paidOut && <p className="mt-2 px-1 text-sm text-muted-foreground">{t("expensesHint")}</p>}
        {usesShifts && rows.length > 0 && <h2 className="mt-6 mb-3 text-section-title">{t("reportTitle")}</h2>}
        {(!usesShifts || rows.length > 0) && <DataList
          rows={rows}
          rowKey={(r) => r.staff_id}
          empty={<EmptyState title={t("reportEmpty")} />}
          mobile={(r) => ({
            title: r.staff_name,
            subtitle: r.closed ? `${t("counted")} ${formatBDT(r.counted_cash_paisa ?? 0)}` : t("notClosed"),
            right: r.closed ? <Money paisa={r.difference_paisa} signed /> : <Badge variant="warning">{t("notClosed")}</Badge>,
            rightSub: <span>{t("expected")} <Money paisa={r.expected_cash_paisa} /></span>,
          })}
          columns={[
            { key: "staff", header: t("staff"), cell: (r) => r.staff_name },
            { key: "time", header: tc("time"), cell: (r) => (r.submitted_at ? formatDateTime(r.submitted_at) : <Badge variant="warning">{t("notClosed")}</Badge>) },
            { key: "counted", header: t("counted"), align: "right", cell: (r) => <Money paisa={r.counted_cash_paisa} /> },
            { key: "expected", header: t("expected"), align: "right", cell: (r) => <Money paisa={r.expected_cash_paisa} /> },
            { key: "diff", header: t("difference"), align: "right", cell: (r) => (r.closed ? <Money paisa={r.difference_paisa} signed className="font-semibold" /> : "—") },
          ]}
        />}
      </>
    );
  }

  if (tab === "statement") {
    const rows = (await rpc<StmtRow[]>("statement_report", { p_shop_id: ctx.shop.id, p_date: date })) ?? [];
    return (
      <>
        <PageHeader title={t("title")} />
        {tabs}
        <Toolbar>
          <DateParam value={date} />
        </Toolbar>
        <Section title={t("statementTitle")}>
          <p className="mb-4 text-sm text-muted-foreground">{t("statementBody")}</p>
          <ul className="divide-y overflow-hidden rounded-xl border">
            {rows.map((r) => <StatementRow key={r.method} shopId={ctx.shop.id} date={date} row={r} />)}
          </ul>
        </Section>
      </>
    );
  }

  const [mine, myShifts, drawers] = await Promise.all([
    rpc<MyClose[]>("my_cash_closes", { p_limit: 30 }),
    rpc<MyShift[]>("my_shifts", { p_limit: 30 }),
    rpc<CashDrawers>("cash_drawers", { p_shop_id: ctx.shop.id }),
  ]);
  // A shift left open after the rule is turned off can still be closed here.
  if (drawers && (drawers.required || drawers.drawers.some((d) => d.mine))) {
    return (
      <>
        <PageHeader title={t("title")} />
        {tabs}
        <div className="grid items-start gap-4 md:grid-cols-2">
          <ShiftPanel shopId={ctx.shop.id} state={drawers} />
          <Section title={t("myShifts")} bodyClassName="p-0">
            {(myShifts ?? []).length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("myShiftsEmpty")}</p> : (
              <ul className="divide-y">
                {(myShifts ?? []).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm md:px-6">
                    <span className="flex min-w-0 flex-col">
                      <span>{formatDateTime(s.opened_at)}</span>
                      <span className="text-xs text-muted-foreground">{t("drawer", { no: s.drawer_no })} · {t("openingShort")} <Money paisa={s.opening_cash_paisa} /></span>
                    </span>
                    <Money paisa={s.counted_cash_paisa} className="font-medium" />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </>
    );
  }
  const closedToday = (mine ?? []).find((c) => c.business_date === todayDhaka());
  return (
    <>
      <PageHeader title={t("title")} />
      {tabs}
      <div className="grid gap-4 md:grid-cols-2">
        <Section title={t("closeTitle")}>
          {closedToday ? (
            <p className="text-sm">{t("alreadyClosed", { time: formatDateTime(closedToday.submitted_at) })} <Money paisa={closedToday.counted_cash_paisa} className="font-semibold" /></p>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted-foreground">{t("closeBody")}</p>
              <CashCloseForm shopId={ctx.shop.id} />
            </>
          )}
        </Section>
        <Section title={t("history")} bodyClassName="p-0">
          {(mine ?? []).length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("historyEmpty")}</p> : (
            <ul className="divide-y">
              {(mine ?? []).map((c) => (
                <li key={c.id} className="flex justify-between px-4 py-2.5 text-sm md:px-6">
                  <span>{formatDate(c.business_date)}</span>
                  <Money paisa={c.counted_cash_paisa} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
