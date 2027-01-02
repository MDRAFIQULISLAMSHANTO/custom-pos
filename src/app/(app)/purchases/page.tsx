import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { docNo, docNumber } from "@/lib/doc-no";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { likeTerm, optionalPeriod, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, PeriodFilter, SelectFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Row = {
  id: string; purchase_no: number; supplier_name: string | null; supplier_invoice_no: string | null;
  total_paisa: number; received_on: string | null; created_at: string; voided_at: string | null;
};
type BillDue = { purchase_id: string; outstanding_paisa: number; due_date: string; days_overdue: number };

const LIMIT = 1000;
const ALL_OPEN = 9999; // days ahead: every bill with something still open

export default async function PurchasesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("purchases");
  const { formatDate, formatDay } = await getDates();
  const tc = await getTranslations("common");
  if (ctx.shop.type === "partnership") {
    return (<><PageHeader title={t("title")} /><EmptyState title={t("notAllowed")} /></>);
  }
  const supabase = await db();
  const sp = await searchParams;
  const { from, to } = optionalPeriod(sp);
  const term = searchTerm(sp);
  const status = pick(sp, "status", ["owed", "paid", "voided"]);
  let query = supabase.from("purchases").select("id, purchase_no, supplier_name, supplier_invoice_no, total_paisa, received_on, created_at, voided_at")
    .eq("shop_id", ctx.shop.id).order("created_at", { ascending: false }).limit(LIMIT);
  if (status === "voided") query = query.not("voided_at", "is", null);
  else if (status) query = query.is("voided_at", null);
  if (term) {
    const like = likeTerm(term);
    const no = docNumber("purchase", term);
    query = query.or(`supplier_name.ilike.${like},supplier_invoice_no.ilike.${like}${no !== null ? `,purchase_no.eq.${no}` : ""}`);
  }
  const [{ data }, bills] = await Promise.all([
    query,
    rpc<BillDue[]>("supplier_bills_due", { p_shop_id: ctx.shop.id, p_days: ALL_OPEN }),
  ]);
  const open = new Map((bills ?? []).map((b) => [b.purchase_id, b]));
  const day = (r: Row) => r.received_on ?? r.created_at;
  const dayKey = (r: Row) => r.received_on ?? new Date(new Date(r.created_at).getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
  const all = (data ?? []) as Row[];
  const rows = all.filter((r) => (!from || dayKey(r) >= from) && (!to || dayKey(r) <= to)
    && (status !== "owed" || open.has(r.id)) && (status !== "paid" || !open.has(r.id)));
  const filtered = Boolean(from || to || term || status);
  const newButton = <Button asChild><Link href="/purchases/new"><Plus /> {t("new")}</Link></Button>;

  const state = (r: Row) => {
    if (r.voided_at) return <StatusBadge status="voided" />;
    const bill = open.get(r.id);
    if (!bill) return <StatusBadge status="paid" />;
    return (
      <Badge variant={Number(bill.days_overdue) > 0 ? "danger" : "warning"}>
        {t("dueOn", { amount: formatBDT(Number(bill.outstanding_paisa)), date: formatDay(bill.due_date) })}
      </Badge>
    );
  };

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={newButton} />
      <FilterBar
        search={t("searchPlaceholder")}
        keys={["status", "from", "to"]}
        meta={t("count", { count: rows.length })}
        note={all.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}
      >
        <SelectFilter label={tc("show")} paramName="status" value={status} allLabel={tc("all")}
          options={[{ value: "owed", label: t("stillOwedFilter") }, { value: "paid", label: tc("paid") }, { value: "voided", label: t("voided") }]} />
        <PeriodFilter from={from} to={to} optional />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/purchases/${r.id}`}
        empty={filtered ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={newButton} />}
        mobile={(r) => ({
          title: `${docNo("purchase", r.purchase_no)} · ${r.supplier_name ?? "—"}`,
          subtitle: `${formatDate(day(r))}${r.supplier_invoice_no ? ` · ${r.supplier_invoice_no}` : ""}`,
          right: <Money paisa={r.total_paisa} />,
          rightSub: state(r),
        })}
        columns={[
          { key: "no", header: t("purchase"), sort: (r) => r.purchase_no, className: "whitespace-nowrap", cell: (r) => docNo("purchase", r.purchase_no) },
          { key: "date", header: t("received"), sort: dayKey, className: "whitespace-nowrap", cell: (r) => formatDate(day(r)) },
          { key: "supplier", header: t("supplier"), sort: (r) => r.supplier_name, cell: (r) => r.supplier_name ?? "—" },
          { key: "inv", header: t("supplierInvoice"), sort: (r) => r.supplier_invoice_no, cell: (r) => r.supplier_invoice_no ?? "—" },
          { key: "total", header: tc("total"), align: "right", sort: (r) => Number(r.total_paisa), cell: (r) => <Money paisa={r.total_paisa} /> },
          { key: "status", header: tc("status"), sort: (r) => (r.voided_at ? "z" : open.get(r.id)?.due_date ?? "y"), cell: state },
        ]}
      />
    </>
  );
}
