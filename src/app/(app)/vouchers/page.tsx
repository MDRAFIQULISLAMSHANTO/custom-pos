import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, readAll } from "@/lib/data";
import { param, searchTerm, type SearchParams } from "@/lib/params";
import { businessMonth, todayDhaka } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { formatBDT } from "@/lib/money";
import { CircleCheck, Gift, ReceiptText } from "@/components/icons";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { Notice } from "@/components/app/notice";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { FilterBar, TabFilter } from "@/components/app/filters";
import { IssueVoucherButton, PrintVoucherButton, VoidVoucherButton } from "./voucher-actions";

export async function generateMetadata() {
  const t = await getTranslations("vouchers");
  return { title: t("title") };
}

type Row = {
  id: string; code: string; amount_paisa: number; expires_on: string | null; status: "issued" | "redeemed" | "void";
  note: string | null; created_at: string; redeemed_at: string | null; redeemed_sale_id: string | null;
  sales: { bill_no: number } | null;
};

export default async function VouchersPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin");
  const t = await getTranslations("vouchers");
  const { formatDate } = await getDates();
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const view = param(sp, "view") === "used" ? "used" : param(sp, "view") === "all" ? "all" : "open";
  const supabase = await db();
  const data = await readAll<Row>((a, b) => supabase
    .from("vouchers")
    .select("id, code, amount_paisa, expires_on, status, note, created_at, redeemed_at, redeemed_sale_id, sales:redeemed_sale_id(bill_no)")
    .eq("shop_id", ctx.shop.id)
    .order("created_at", { ascending: false })
    .order("id").range(a, b));
  const today = todayDhaka();
  const all = data.map((v) => ({
    ...v,
    state: v.status === "issued" && v.expires_on !== null && v.expires_on < today ? "expired" : v.status,
  }));
  const q = searchTerm(sp).toLowerCase();
  const rows = all
    .filter((v) => view === "all" || (view === "open" ? v.state === "issued" : v.state !== "issued"))
    .filter((v) => !q || v.code.toLowerCase().includes(q) || (v.note ?? "").toLowerCase().includes(q));
  const month = today.slice(0, 7);
  const inMonth = (at: string | null) => at !== null && businessMonth(new Date(at)) === month;
  const sum = (list: typeof all) => list.reduce((a, v) => a + Number(v.amount_paisa), 0);
  const open = all.filter((v) => v.state === "issued");
  const canIssue = ctx.shop.status === "active";

  const actions = (v: (typeof rows)[number]) => v.state === "issued" ? (
    <span className="flex justify-end gap-1"><PrintVoucherButton id={v.id} /><VoidVoucherButton id={v.id} code={v.code} /></span>
  ) : null;
  const used = (v: (typeof rows)[number]) => v.redeemed_sale_id && v.sales
    ? <Link href={`/sales/${v.redeemed_sale_id}`} className="text-primary hover:underline">{t("usedOn", { no: v.sales.bill_no })}</Link>
    : null;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={canIssue ? <IssueVoucherButton shopId={ctx.shop.id} /> : undefined}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3 md:gap-4">
        <StatCard icon={Gift} label={t("open")} value={formatBDT(sum(open))} hint={t("count", { count: open.length })} />
        <StatCard icon={CircleCheck} label={t("usedMonth")} value={formatBDT(sum(all.filter((v) => v.state === "redeemed" && inMonth(v.redeemed_at))))} hint={t("usedHint")} />
        <StatCard icon={ReceiptText} label={t("issuedMonth")} value={formatBDT(sum(all.filter((v) => v.state !== "void" && inMonth(v.created_at))))} hint={t("issuedHint")} />
      </div>
      <TabFilter
        paramName="view"
        value={view}
        options={[{ value: "open", label: t("open") }, { value: "used", label: t("closed") }, { value: "all", label: tc("all") }]}
      />
      <FilterBar search={t("searchPlaceholder")} meta={tc("rows", { count: rows.length })} />
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(v) => v.id}
        empty={q ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={view === "open" ? t("emptyOpen") : t("empty")} action={canIssue ? <IssueVoucherButton shopId={ctx.shop.id} /> : undefined} />}
        mobile={(v) => ({
          title: <span className="font-mono tracking-wider">{v.code}</span>,
          subtitle: <span className="flex flex-wrap items-center gap-2"><StatusBadge status={`voucher_${v.state}`} />{v.expires_on ? t("validUntil", { date: formatDate(v.expires_on) }) : t("noExpiry")}{used(v)}</span>,
          right: <Money paisa={v.amount_paisa} />,
          rightSub: actions(v),
        })}
        columns={[
          { key: "code", header: t("code"), sort: (v) => v.code, cell: (v) => <span className="font-mono tracking-wider">{v.code}</span> },
          { key: "amount", header: t("amount"), align: "right", sort: (v) => Number(v.amount_paisa), cell: (v) => <Money paisa={v.amount_paisa} /> },
          { key: "status", header: tc("status"), sort: (v) => v.state, cell: (v) => <span className="flex items-center gap-2"><StatusBadge status={`voucher_${v.state}`} />{used(v)}</span> },
          { key: "expires", header: t("expires"), sort: (v) => v.expires_on, className: "whitespace-nowrap", cell: (v) => (v.expires_on ? formatDate(v.expires_on) : t("noExpiry")) },
          { key: "issued", header: t("issuedOn"), sort: (v) => v.created_at, className: "whitespace-nowrap", cell: (v) => formatDate(v.created_at) },
          { key: "note", header: t("note"), cell: (v) => <span className="text-xs text-muted-foreground">{v.note ?? ""}</span> },
          { key: "actions", header: "", align: "right", cell: actions },
        ]}
      />
      <Notice tone="neutral" className="mt-4">{t("rule")}</Notice>
    </>
  );
}
