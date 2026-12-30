import { getTranslations } from "next-intl/server";
import { requireRole, isAdmin } from "@/lib/session";
import { rpc } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { formatDate, formatDateTime, todayDhaka } from "@/lib/dates";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { Section, Toolbar } from "@/components/app/card-section";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { TabFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { CashCloseForm, DateParam, StatementRow } from "./cash-forms";

type MyClose = { id: string; business_date: string; counted_cash_paisa: number; submitted_at: string };
type ReportRow = { staff_id: string; staff_name: string; closed: boolean; counted_cash_paisa: number | null; expected_cash_paisa: number; difference_paisa: number | null; submitted_at: string | null };
type StmtRow = { method: string; app_total_paisa: number; statement_total_paisa: number | null; difference_paisa: number | null };

export default async function CashPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("cash");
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
    const rows = (await rpc<ReportRow[]>("cash_close_report", { p_shop_id: ctx.shop.id, p_date: date })) ?? [];
    return (
      <>
        <PageHeader title={t("title")} />
        {tabs}
        <Toolbar meta={tc("rows", { count: rows.length })}>
          <DateParam value={date} />
        </Toolbar>
        <DataList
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
        />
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

  const mine = await rpc<MyClose[]>("my_cash_closes", { p_limit: 30 });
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
