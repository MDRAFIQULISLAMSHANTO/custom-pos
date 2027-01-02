import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, readAll } from "@/lib/data";
import { param, pick, searchTerm, type SearchParams } from "@/lib/params";
import type { Customer } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, SelectFilter, TabFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { formatBDT } from "@/lib/money";
import { businessMonth, todayDhaka } from "@/lib/dates";
import { RankBars } from "@/components/app/rank-bars";
import { AddCustomerButton } from "./customer-actions";

type Top = { customer_id: string; name: string; phone: string; bills: number; sales_paisa: number };

export default async function CustomersPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("customers");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const q = searchTerm(sp).toLowerCase();
  const status = pick(sp, "status", ["active", "inactive"]);
  const view = param(sp, "view") === "due" ? "due" : param(sp, "view") === "credit" ? "credit" : "all";
  const supabase = await db();
  const [data, dues, { data: top }] = await Promise.all([
    readAll<Customer>((a, b) => supabase.from("customers").select("*").eq("shop_id", ctx.shop.id).order("name").order("id").range(a, b)),
    readAll<{ customer_id: string; due_paisa: number }>((a, b) => supabase.rpc("customer_dues", { p_shop_id: ctx.shop.id }).order("customer_id").range(a, b)),
    // Feedback 6: the month's best customers, for a gift or a thank-you.
    supabase.rpc("report_top_customers", { p_shop_id: ctx.shop.id, p_from: `${businessMonth()}-01`, p_to: todayDhaka(), p_limit: 5 }),
  ]);
  const dueMap = new Map(dues.map((d) => [d.customer_id, Number(d.due_paisa)]));
  const rows = data
    .map((c) => ({ ...c, due: dueMap.get(c.id) ?? 0 }))
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q))
    .filter((c) => !status || c.is_active === (status === "active"))
    .filter((c) => view === "all" || (view === "due" ? c.due > 0 : c.due < 0));
  const totalDue = rows.reduce((a, c) => a + Math.max(0, c.due), 0);
  const totalCredit = rows.reduce((a, c) => a + Math.max(0, -c.due), 0);
  const balance = (due: number) =>
    due < 0
      ? <span className="money font-semibold text-success-text">{t("balanceCredit", { amount: formatBDT(-due) })}</span>
      : <Money paisa={due} className={due > 0 ? "font-semibold text-warning-text" : ""} />;
  return (
    <>
      <PageHeader
        title={t("title")}
        description={`${t("description")} · ${t("due")} ${formatBDT(totalDue)}${totalCredit > 0 ? ` · ${t("balanceCredit", { amount: formatBDT(totalCredit) })}` : ""}`}
        actions={<AddCustomerButton shopId={ctx.shop.id} />}
      />
      {/* A tab strip is not a filter: it switches which customers you are
          looking at, so it heads the screen rather than sitting in the dial. */}
      <TabFilter
        paramName="view"
        value={view}
        options={[{ value: "all", label: tc("all") }, { value: "due", label: t("withDue") }, { value: "credit", label: t("withCredit") }]}
      />
      <FilterBar search={t("searchPlaceholder")} keys={["status"]} meta={tc("rows", { count: rows.length })}>
        <SelectFilter label={tc("status")} paramName="status" value={status} allLabel={tc("all")}
          options={[{ value: "active", label: t("active") }, { value: "inactive", label: t("inactive") }]} />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(c) => c.id}
        href={(c) => `/customers/${c.id}`}
        empty={q || status || view !== "all" ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={<AddCustomerButton shopId={ctx.shop.id} />} />}
        mobile={(c) => ({ title: c.name, subtitle: c.phone, right: c.due ? balance(c.due) : undefined, rightSub: !c.is_active ? t("inactive") : undefined })}
        columns={[
          { key: "name", header: t("name"), sort: (c) => c.name, cell: (c) => <span className="flex items-center gap-2">{c.name}{!c.is_active && <Badge variant="muted">{t("inactive")}</Badge>}</span> },
          { key: "phone", header: t("phone"), sort: (c) => c.phone, cell: (c) => <span className="font-mono text-xs">{c.phone}</span> },
          { key: "limit", header: t("dueLimit"), align: "right", sort: (c) => c.due_limit_paisa, cell: (c) => (c.due_limit_paisa === null ? t("noLimit") : <Money paisa={c.due_limit_paisa} />) },
          { key: "due", header: t("balance"), align: "right", sort: (c) => c.due, cell: (c) => balance(c.due) },
        ]}
      />
      {view === "all" && !q && !status && (
        <RankBars
          id="best-customers"
          title={t("bestTitle")}
          description={t("bestHint")}
          empty={t("bestEmpty")}
          limit={5}
          className="mt-4"
          rows={((top ?? []) as Top[]).map((r) => ({
            key: r.customer_id,
            label: r.name,
            sub: t("billCount", { count: Number(r.bills) }),
            value: Number(r.sales_paisa),
            amount: formatBDT(Number(r.sales_paisa)),
            href: `/customers/${r.customer_id}`,
          }))}
        />
      )}
    </>
  );
}
