import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { spanRange } from "@/lib/dates";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { pick, presetRange, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, SelectFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NewSupplierButton } from "./supplier-forms";

type Row = { id: string; name: string; phone: string | null; is_active: boolean; due_paisa: number };
type BillDue = { supplier_id: string; due_date: string; days_overdue: number };
type Ageing = { supplier_id: string; oldest_days: number };

/** Far enough ahead to bring every open bill. */
const ALL_OPEN = 36_500;
const SHOW = ["owed", "late", "paid", "inactive"];
const n = (v: unknown) => Number(v ?? 0);

export default async function SuppliersPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  // Only the shops that buy keep suppliers; a partnership shop is stocked by the depot.
  if (ctx.shop.type === "partnership") redirect("/not-allowed");
  const t = await getTranslations("suppliers");
  const tc = await getTranslations("common");
  const { formatDate } = await getDates();
  const sp = await searchParams;
  const month = presetRange("thisMonth");
  const range = spanRange(month.from, month.to);
  const supabase = await db();

  const [all, bills, ageing, { data: bought }] = await Promise.all([
    rpc<Row[]>("suppliers_list", { p_shop_id: ctx.shop.id }),
    rpc<BillDue[]>("supplier_bills_due", { p_shop_id: ctx.shop.id, p_days: ALL_OPEN }),
    rpc<Ageing[]>("supplier_dues_ageing", { p_shop_id: ctx.shop.id }),
    supabase.from("purchases").select("supplier_id").eq("shop_id", ctx.shop.id).is("voided_at", null)
      .gte("created_at", range.from.toISOString()).lt("created_at", range.to.toISOString()),
  ]);
  // Bills come back with the earliest date first, so the first one seen is the next to pay.
  const payBy = new Map<string, string>();
  for (const b of bills ?? []) if (!payBy.has(b.supplier_id)) payBy.set(b.supplier_id, b.due_date);
  const late = new Set((ageing ?? []).filter((a) => n(a.oldest_days) > 0).map((a) => a.supplier_id));
  const count = new Map<string, number>();
  for (const p of (bought ?? []) as { supplier_id: string | null }[]) {
    if (p.supplier_id) count.set(p.supplier_id, (count.get(p.supplier_id) ?? 0) + 1);
  }

  const q = searchTerm(sp).toLowerCase();
  const show = pick(sp, "show", SHOW);
  const matches = (r: Row) => {
    if (show === "owed") return n(r.due_paisa) > 0;
    if (show === "late") return late.has(r.id);
    if (show === "paid") return n(r.due_paisa) <= 0;
    return show !== "inactive" || !r.is_active;
  };
  const rows = (all ?? []).filter((r) => (!q || r.name.toLowerCase().includes(q) || (r.phone ?? "").includes(q)) && matches(r));
  const owed = (all ?? []).reduce((a, r) => a + Math.max(0, n(r.due_paisa)), 0);

  const state = (r: Row) => (
    <span className="inline-flex flex-wrap gap-1">
      {late.has(r.id) ? <Badge variant="danger">{t("late")}</Badge>
        : n(r.due_paisa) > 0 ? <Badge variant="warning">{t("toPay")}</Badge>
        : <Badge variant="success">{tc("paid")}</Badge>}
      {!r.is_active && <Badge variant="muted">{t("inactive")}</Badge>}
    </span>
  );
  // Paid more than was owed: said in words, never as a red minus.
  const balance = (r: Row) => (n(r.due_paisa) < 0
    ? <span className="inline-flex flex-wrap justify-end gap-x-1.5"><Money paisa={0} /><span className="text-xs text-muted-foreground">{t("advancePaid", { amount: formatBDT(-n(r.due_paisa)) })}</span></span>
    : <Money paisa={n(r.due_paisa)} />);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("owedInAll", { amount: formatBDT(owed) })}
        actions={
          <>
            <Button variant="outline" asChild><Link href="/purchases">{t("seePurchases")}</Link></Button>
            <NewSupplierButton shopId={ctx.shop.id} />
          </>
        }
      />
      <FilterBar search={t("searchPlaceholder")} keys={["show"]} meta={t("count", { count: rows.length })}>
        <SelectFilter label={tc("show")} paramName="show" value={show} allLabel={tc("all")}
          options={[
            { value: "owed", label: t("toPay") }, { value: "late", label: t("late") },
            { value: "paid", label: tc("paid") }, { value: "inactive", label: t("inactive") },
          ]} />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/suppliers/${r.id}`}
        empty={<EmptyState title={q || show ? tc("noMatch") : t("empty")} />}
        mobile={(r) => ({
          title: r.name,
          subtitle: [r.phone, payBy.has(r.id) ? t("payByDate", { date: formatDate(payBy.get(r.id)!) }) : null].filter(Boolean).join(" · "),
          right: balance(r),
          rightSub: state(r),
        })}
        columns={[
          { key: "name", header: t("supplier"), sort: (r) => r.name, cell: (r) => r.name },
          { key: "phone", header: t("phone"), sort: (r) => r.phone, className: "whitespace-nowrap", cell: (r) => r.phone ?? "—" },
          { key: "bills", header: t("billsThisMonth"), align: "right", sort: (r) => count.get(r.id) ?? 0, cell: (r) => count.get(r.id) ?? 0 },
          { key: "by", header: t("payBy"), sort: (r) => payBy.get(r.id), className: "whitespace-nowrap", cell: (r) => (payBy.has(r.id) ? formatDate(payBy.get(r.id)!) : "—") },
          { key: "due", header: t("youOwe"), align: "right", sort: (r) => n(r.due_paisa), cell: balance },
          { key: "status", header: tc("status"), sort: (r) => (late.has(r.id) ? 0 : n(r.due_paisa) > 0 ? 1 : 2), cell: state },
        ]}
      />
    </>
  );
}
