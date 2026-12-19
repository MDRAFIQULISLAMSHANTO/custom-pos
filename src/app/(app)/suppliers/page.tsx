import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { rpc } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { param, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatCard } from "@/components/app/stat-card";
import { FilterBar, SelectFilter, TabFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { NewSupplierButton } from "./supplier-forms";

type Row = {
  id: string; name: string; phone: string | null; payment_terms_days: number | null;
  is_active: boolean; due_paisa: number; bills: number; last_purchase_at: string | null;
};
type Ageing = {
  supplier_id: string; supplier_name: string; outstanding_paisa: number; not_due_paisa: number;
  d1_30_paisa: number; d31_60_paisa: number; d61_90_paisa: number; over_90_paisa: number; oldest_days: number;
};
type BillDue = {
  purchase_id: string; purchase_no: number; supplier_name: string; supplier_invoice_no: string | null;
  total_paisa: number; outstanding_paisa: number; due_date: string; days_overdue: number;
};

const n = (v: unknown) => Number(v ?? 0);
const TABS = ["overview", "bills"];

export default async function SuppliersPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  // Only the shops that buy keep suppliers; a partnership shop is stocked by the depot.
  if (ctx.shop.type === "partnership") redirect("/dashboard");
  const t = await getTranslations("suppliers");
  const tc = await getTranslations("common");
  const td = await getTranslations("dues");
  const sp = await searchParams;
  const tabParam = param(sp, "tab");
  const tab = TABS.includes(tabParam ?? "") ? tabParam! : TABS[0]!;

  const [rows, ageing, week] = await Promise.all([
    rpc<Row[]>("suppliers_list", { p_shop_id: ctx.shop.id }),
    rpc<Ageing[]>("supplier_dues_ageing", { p_shop_id: ctx.shop.id }),
    rpc<BillDue[]>("supplier_bills_due", { p_shop_id: ctx.shop.id, p_days: 7 }),
  ]);
  const q = searchTerm(sp).toLowerCase();
  const status = pick(sp, "status", ["active", "inactive"]);
  const owing = pick(sp, "owing", ["owed", "settled"]);
  const overdueOnly = pick(sp, "overdue", ["yes"]);
  const list = (rows ?? []).filter((r) =>
    (!q || r.name.toLowerCase().includes(q) || (r.phone ?? "").includes(q))
    && (!status || r.is_active === (status === "active"))
    && (!owing || (n(r.due_paisa) > 0) === (owing === "owed")));
  const aged = ageing ?? [];
  const bills = week ?? [];
  const shownBills = bills.filter((r) =>
    (!q || r.supplier_name.toLowerCase().includes(q) || (r.supplier_invoice_no ?? "").toLowerCase().includes(q) || `#${n(r.purchase_no)}`.includes(q))
    && (!overdueOnly || n(r.days_overdue) > 0));
  const filtered = Boolean(q || (tab === "bills" ? overdueOnly : status || owing));
  const owed = aged.reduce((a, r) => a + n(r.outstanding_paisa), 0);
  const dueThisWeek = bills.reduce((a, r) => a + n(r.outstanding_paisa), 0);
  const overSixty = aged.reduce((a, r) => a + n(r.d61_90_paisa) + n(r.over_90_paisa), 0);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<NewSupplierButton shopId={ctx.shop.id} />} />
      <TabFilter value={tab} options={TABS.map((v) => ({ value: v, label: t(`tabs.${v}` as never) }))} />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard label={t("totalOwed")} value={formatBDT(owed)}
          hint={overSixty > 0 ? td("overSixty", { amount: formatBDT(overSixty) }) : undefined}
          tone={overSixty > 0 ? "warning" : undefined} />
        <StatCard label={t("dueThisWeek")} value={formatBDT(dueThisWeek)} tone={dueThisWeek > 0 ? "warning" : undefined} />
        <StatCard label={td("notDue")} value={formatBDT(aged.reduce((a, r) => a + n(r.not_due_paisa), 0))} />
        <StatCard label={td("over_90")} value={formatBDT(aged.reduce((a, r) => a + n(r.over_90_paisa), 0))}
          tone={aged.some((r) => n(r.over_90_paisa) > 0) ? "danger" : undefined} />
      </div>

      {tab === "bills" ? (
        <FilterBar search={t("billSearch")} keys={["overdue"]} meta={tc("rows", { count: shownBills.length })}>
          <SelectFilter label={tc("status")} paramName="overdue" value={overdueOnly} allLabel={tc("all")} options={[{ value: "yes", label: t("overdue") }]} />
        </FilterBar>
      ) : (
        <FilterBar search={t("searchPlaceholder")} keys={["owing", "status"]} meta={tc("rows", { count: list.length })}>
          <SelectFilter label={t("balanceFilter")} paramName="owing" value={owing} allLabel={tc("all")}
            options={[{ value: "owed", label: t("withOwed") }, { value: "settled", label: t("settled") }]} />
          <SelectFilter label={tc("status")} paramName="status" value={status} allLabel={tc("all")}
            options={[{ value: "active", label: t("active") }, { value: "inactive", label: t("inactive") }]} />
        </FilterBar>
      )}

      {tab === "bills" ? (
        <DataList
          rows={shownBills}
          rowKey={(r) => r.purchase_id}
          href={(r) => `/purchases/${r.purchase_id}`}
          empty={<EmptyState title={filtered ? tc("noMatch") : t("dueThisWeekEmpty")} />}
          footer={<span className="flex justify-between"><span>{t("dueThisWeek")}</span><Money paisa={shownBills.reduce((a, r) => a + n(r.outstanding_paisa), 0)} /></span>}
          mobile={(r) => ({
            title: r.supplier_name,
            subtitle: `${r.supplier_invoice_no ?? `#${n(r.purchase_no)}`} · ${formatDate(r.due_date)}`,
            right: <Money paisa={n(r.outstanding_paisa)} />,
            rightSub: n(r.days_overdue) > 0
              ? <Badge variant="danger">{td("overdueBy", { days: n(r.days_overdue) })}</Badge>
              : undefined,
          })}
          columns={[
            { key: "s", header: t("title"), cell: (r) => r.supplier_name },
            { key: "b", header: t("bill"), cell: (r) => <span className="font-mono text-xs">{r.supplier_invoice_no ?? `#${n(r.purchase_no)}`}</span> },
            { key: "d", header: td("dueOn", { date: "" }).trim(), cell: (r) => formatDate(r.due_date) },
            {
              key: "o", header: t("overdue"),
              cell: (r) => (n(r.days_overdue) > 0 ? <Badge variant="danger">{td("overdueBy", { days: n(r.days_overdue) })}</Badge> : "—"),
            },
            { key: "t", header: tc("total"), align: "right", cell: (r) => <Money paisa={n(r.total_paisa)} /> },
            { key: "l", header: td("outstanding"), align: "right", cell: (r) => <Money paisa={n(r.outstanding_paisa)} className="font-semibold" /> },
          ]}
        />
      ) : (
        <DataList
          rows={list}
          rowKey={(r) => r.id}
          href={(r) => `/suppliers/${r.id}`}
          empty={<EmptyState title={filtered ? tc("noMatch") : t("empty")} />}
          footer={<span className="flex justify-between"><span>{t("totalOwed")}</span><Money paisa={filtered ? list.reduce((a, r) => a + Math.max(0, n(r.due_paisa)), 0) : owed} /></span>}
          mobile={(r) => ({
            title: r.name,
            subtitle: `${t("bills")} ${n(r.bills)}${r.last_purchase_at ? ` · ${formatDate(r.last_purchase_at)}` : ""}`,
            right: <Money paisa={n(r.due_paisa)} />,
            rightSub: r.is_active ? undefined : <Badge variant="muted">{t("inactive")}</Badge>,
          })}
          columns={[
            { key: "n", header: t("name"), cell: (r) => r.name },
            { key: "p", header: t("phone"), cell: (r) => <span className="money">{r.phone ?? "—"}</span> },
            { key: "tm", header: t("terms"), align: "right", cell: (r) => (r.payment_terms_days === null ? "—" : n(r.payment_terms_days)) },
            { key: "b", header: t("bills"), align: "right", cell: (r) => n(r.bills) },
            { key: "l", header: t("lastPurchase"), cell: (r) => (r.last_purchase_at ? formatDate(r.last_purchase_at) : "—") },
            { key: "d", header: t("owed"), align: "right", cell: (r) => <Money paisa={n(r.due_paisa)} className="font-semibold" /> },
          ]}
        />
      )}
    </>
  );
}
