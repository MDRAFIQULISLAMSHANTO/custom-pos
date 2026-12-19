import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { formatDateTime, todayDhaka } from "@/lib/dates";
import { likeTerm, param, periodFromParams, pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, PeriodFilter, SelectFilter } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";

type Row = { id: string; bill_no: number; total_paisa: number; items_qty: number; created_at: string; staff_id: string; price_type: string; customers: { name: string } | null };

const LIMIT = 500;
const METHODS = ["cash", "bkash", "nagad", "rocket", "card_bank", "due", "credit", "voucher"];

export default async function SalesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("sales");
  const tc = await getTranslations("common");
  const isStaff = ctx.role === "staff";
  const sp = await searchParams;
  const { from, to } = isStaff ? { from: todayDhaka(), to: todayDhaka() } : periodFromParams(sp, "today");
  const term = searchTerm(sp);
  const staff = isStaff ? null : (param(sp, "staff") ?? null);
  const price = pick(sp, "price", ["retail", "wholesale"]);
  const method = pick(sp, "method", METHODS);
  const supabase = await db();
  // A bill is asked for by its number, or by who bought: the number is matched on the
  // bill, the name through the customer (so a walk-in never matches a name).
  const billNo = /^#?(\d{1,15})$/.exec(term)?.[1];
  let query = supabase
    .from("sales")
    .select(`id, bill_no, total_paisa, items_qty, created_at, staff_id, price_type, customers${term && !billNo ? "!inner" : ""}(name)${method ? ", sale_payments!inner(method)" : ""}`)
    .eq("shop_id", ctx.shop.id).gte("business_date", from).lte("business_date", to)
    .order("created_at", { ascending: false }).limit(LIMIT);
  if (billNo) query = query.eq("bill_no", Number(billNo));
  else if (term) query = query.or(`name.ilike.${likeTerm(term)},phone.ilike.${likeTerm(term)}`, { referencedTable: "customers" });
  if (staff) query = query.eq("staff_id", staff);
  if (price) query = query.eq("price_type", price);
  if (method) query = query.eq("sale_payments.method", method);
  const [{ data }, people, { data: team }] = await Promise.all([
    query,
    getProfilesMap(),
    supabase.from("profiles").select("user_id, display_name").eq("shop_id", ctx.shop.id).order("display_name"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const filtered = Boolean(term || staff || price || method);
  const total = rows.reduce((a, r) => a + r.total_paisa, 0);
  return (
    <>
      <PageHeader title={isStaff ? t("staffTitle") : t("title")} description={`${tc("items", { count: rows.length })} · ${formatBDT(total)}`} />
      <FilterBar
        search={t("searchPlaceholder")}
        pinned={isStaff ? undefined : <PeriodFilter from={from} to={to} />}
        keys={["staff", "price", "method"]}
        meta={tc("rows", { count: rows.length })}
        note={rows.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}
      >
        {!isStaff && (
          <SelectFilter label={t("staff")} paramName="staff" value={staff} allLabel={tc("all")}
            options={((team ?? []) as { user_id: string; display_name: string }[]).map((p) => ({ value: p.user_id, label: p.display_name }))} />
        )}
        <SelectFilter label={tc("method")} paramName="method" value={method} allLabel={tc("all")}
          options={METHODS.map((m) => ({ value: m, label: tc(`paymentMethod.${m}` as never) }))} />
        <SelectFilter label={t("priceType")} paramName="price" value={price} allLabel={tc("all")}
          options={["retail", "wholesale"].map((v) => ({ value: v, label: tc(`priceType.${v}` as never) }))} />
      </FilterBar>
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        href={(r) => `/sales/${r.id}`}
        empty={<EmptyState title={filtered ? tc("noMatch") : t("empty")} />}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={total} /></span>}
        mobile={(r) => ({
          title: `${t("bill", { no: r.bill_no })} · ${r.customers?.name ?? t("walkIn")}`,
          subtitle: `${formatDateTime(r.created_at)} · ${people.get(r.staff_id) ?? ""}`,
          right: <Money paisa={r.total_paisa} />,
          rightSub: r.price_type === "wholesale" ? tc("priceType.wholesale") : undefined,
        })}
        columns={[
          { key: "bill", header: "#", cell: (r) => r.bill_no },
          { key: "time", header: tc("time"), cell: (r) => formatDateTime(r.created_at) },
          { key: "customer", header: t("customer"), cell: (r) => r.customers?.name ?? t("walkIn") },
          { key: "staff", header: t("staff"), cell: (r) => people.get(r.staff_id) ?? "—" },
          { key: "price", header: t("priceType"), cell: (r) => r.price_type === "wholesale" ? <Badge variant="info">{tc("priceType.wholesale")}</Badge> : tc("priceType.retail") },
          { key: "items", header: tc("qty"), align: "right", cell: (r) => r.items_qty },
          { key: "total", header: tc("total"), align: "right", cell: (r) => <Money paisa={r.total_paisa} /> },
        ]}
      />
    </>
  );
}
