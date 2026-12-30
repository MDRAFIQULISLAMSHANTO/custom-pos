import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { formatDate, spanRange } from "@/lib/dates";
import { likeTerm, optionalPeriod, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, PeriodFilter, SelectFilter } from "@/components/app/filters";
import { Button } from "@/components/ui/button";

type Row = { id: string; purchase_no: number; supplier_name: string | null; supplier_invoice_no: string | null; total_paisa: number; created_at: string; voided_at: string | null };

const LIMIT = 200;

export default async function PurchasesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("purchases");
  const tc = await getTranslations("common");
  if (ctx.shop.type === "partnership") {
    return (<><PageHeader title={t("title")} /><EmptyState title={t("notAllowed")} /></>);
  }
  const supabase = await db();
  const sp = await searchParams;
  const { from, to } = optionalPeriod(sp);
  const term = searchTerm(sp);
  const status = pick(sp, "status", ["valid", "voided"]);
  let query = supabase.from("purchases").select("id, purchase_no, supplier_name, supplier_invoice_no, total_paisa, created_at, voided_at")
    .eq("shop_id", ctx.shop.id).order("created_at", { ascending: false }).limit(LIMIT);
  if (from) query = query.gte("created_at", spanRange(from, from).from.toISOString());
  if (to) query = query.lt("created_at", spanRange(to, to).to.toISOString());
  if (status === "voided") query = query.not("voided_at", "is", null);
  if (status === "valid") query = query.is("voided_at", null);
  if (term) {
    const like = likeTerm(term);
    const no = /^#?(\d{1,15})$/.exec(term)?.[1];
    query = query.or(`supplier_name.ilike.${like},supplier_invoice_no.ilike.${like}${no ? `,purchase_no.eq.${no}` : ""}`);
  }
  const { data } = await query;
  const filtered = Boolean(from || to || term || status);
  const rows = (data ?? []) as Row[];
  const newButton = <Button asChild><Link href="/purchases/new"><Plus /> {t("new")}</Link></Button>;
  return (
    <>
      <PageHeader title={ctx.role === "depot_admin" ? t("companyTitle") : t("ownTitle")} actions={newButton} />
      <FilterBar
        search={t("searchPlaceholder")}
        keys={["status", "from", "to"]}
        meta={tc("rows", { count: rows.length })}
        note={rows.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}
      >
        <SelectFilter label={tc("status")} paramName="status" value={status} allLabel={tc("all")}
          options={[{ value: "valid", label: t("valid") }, { value: "voided", label: t("voided") }]} />
        <PeriodFilter from={from} to={to} optional />
      </FilterBar>
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/purchases/${r.id}`}
        empty={filtered ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={newButton} />}
        mobile={(r) => ({
          title: `#${r.purchase_no} · ${r.supplier_name ?? "—"}`,
          subtitle: `${formatDate(r.created_at)}${r.supplier_invoice_no ? ` · ${r.supplier_invoice_no}` : ""}`,
          right: <Money paisa={r.total_paisa} />,
          rightSub: r.voided_at ? <StatusBadge status="voided" /> : undefined,
        })}
        columns={[
          { key: "no", header: "#", cell: (r) => r.purchase_no },
          { key: "date", header: tc("date"), cell: (r) => formatDate(r.created_at) },
          { key: "supplier", header: t("supplier"), cell: (r) => r.supplier_name ?? "—" },
          { key: "inv", header: t("supplierInvoice"), cell: (r) => r.supplier_invoice_no ?? "—" },
          { key: "total", header: tc("total"), align: "right", cell: (r) => <Money paisa={r.total_paisa} /> },
          { key: "status", header: tc("status"), cell: (r) => (r.voided_at ? <StatusBadge status="voided" /> : null) },
        ]}
      />
    </>
  );
}
