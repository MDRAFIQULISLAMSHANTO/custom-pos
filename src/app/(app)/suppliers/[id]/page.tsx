import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { docNo, docNote } from "@/lib/doc-no";
import { spanRange } from "@/lib/dates";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { optionalPeriod, pick, type SearchParams } from "@/lib/params";
import { Section } from "@/components/app/card-section";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, PeriodFilter, SelectFilter, ShowAllDates } from "@/components/app/filters";
import { Sums } from "@/components/app/sums";
import { Badge } from "@/components/ui/badge";
import {
  EditSupplierButton, PaySupplierButton, SupplierAdjustmentButton, type OpenBill, type Supplier,
} from "../supplier-forms";

type Entry = {
  id: string; entry_at: string; type: string; note: string | null; amount_paisa: number;
  due_date: string | null; balance_paisa: number; ref_table: string | null; ref_id: string | null;
};
type Ageing = {
  supplier_id: string; outstanding_paisa: number; not_due_paisa: number; d1_30_paisa: number;
  d31_60_paisa: number; d61_90_paisa: number; over_90_paisa: number;
};
type Purchase = { id: string; purchase_no: number; supplier_invoice_no: string | null };

/** Far enough ahead to bring every open bill. */
const ALL_OPEN = 36_500;
/** The most entries the database hands over at once; the newest are kept. */
const LIMIT = 1000;
const TYPES = ["purchase", "payment", "adjustment", "void", "return"];
const AGES = ["not_due", "d1_30", "d31_60", "d61_90", "over_90"] as const;
const n = (v: unknown) => Number(v ?? 0);

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  if (ctx.shop.type === "partnership") redirect("/not-allowed");
  const { id } = await params;
  const t = await getTranslations("suppliers");
  const tc = await getTranslations("common");
  const td = await getTranslations("dues");
  const { formatDate } = await getDates();
  const sp = await searchParams;
  const { from, to } = optionalPeriod(sp);

  const supabase = await db();
  // RLS decides this, not the query: another shop's supplier simply is not there.
  const { data: supplier } = await supabase
    .from("suppliers")
    .select("id, name, phone, address, payment_terms_days, note, is_active")
    .eq("id", id)
    .maybeSingle();
  if (!supplier) notFound();
  const s = supplier as Supplier;

  const [{ data: entries }, balances, ageing, bills, { data: purchases }, { data: payments }] = await Promise.all([
    // Always the whole book: the running balance is only right when it starts at the beginning.
    supabase.rpc("supplier_ledger_view", { p_supplier_id: id }).order("entry_at", { ascending: false }).limit(LIMIT),
    rpc<{ id: string; due_paisa: number }[]>("suppliers_list", { p_shop_id: ctx.shop.id }),
    rpc<Ageing[]>("supplier_dues_ageing", { p_shop_id: ctx.shop.id }),
    rpc<(OpenBill & { supplier_id: string })[]>("supplier_bills_due", { p_shop_id: ctx.shop.id, p_days: ALL_OPEN }),
    supabase.from("purchases").select("id, purchase_no, supplier_invoice_no").eq("supplier_id", id),
    supabase.from("supplier_payments").select("id, purchase_id, method, reference").eq("supplier_id", id),
  ]);
  const all = ((entries ?? []) as Entry[]).reverse();
  const due = n((balances ?? []).find((b) => b.id === id)?.due_paisa);
  const open = (bills ?? []).filter((b) => b.supplier_id === id);
  const aged = (ageing ?? []).find((a) => a.supplier_id === id);
  const bought = new Map(((purchases ?? []) as Purchase[]).map((p) => [p.id, p]));
  const paid = new Map(((payments ?? []) as { id: string; purchase_id: string | null; method: string; reference: string | null }[]).map((p) => [p.id, p]));

  const type = pick(sp, "type", TYPES);
  const start = from ? spanRange(from, from).from.getTime() : null;
  const end = to ? spanRange(to, to).to.getTime() : null;
  const rows = all.filter((r) => {
    const at = new Date(r.entry_at).getTime();
    return (!type || r.type === type) && (start === null || at >= start) && (end === null || at < end);
  });

  const purchaseOf = (r: Entry): Purchase | undefined => {
    if (r.ref_table === "purchases" && r.ref_id) return bought.get(r.ref_id);
    const on = r.ref_table === "supplier_payments" && r.ref_id ? paid.get(r.ref_id)?.purchase_id : null;
    return on ? bought.get(on) : undefined;
  };
  const what = (r: Entry) => {
    const bill = purchaseOf(r);
    if (r.type === "purchase" && bill?.supplier_invoice_no) return t("billNo", { no: bill.supplier_invoice_no });
    if (r.type === "payment") {
      const p = r.ref_id ? paid.get(r.ref_id) : undefined;
      if (p) return [t("paidFrom", { method: tc(`paymentMethod.${p.method}` as never) }), p.reference].filter(Boolean).join(" · ");
    }
    return `${t(`type.${r.type}` as never)}${r.note && r.type !== "purchase" ? ` · ${docNote(r.note)}` : ""}`;
  };
  const owes = (r: Entry) => (n(r.balance_paisa) < 0
    ? <span className="text-sm">{t("advancePaid", { amount: formatBDT(-n(r.balance_paisa)) })}</span>
    : <Money paisa={n(r.balance_paisa)} />);
  const next = open[0];
  const billName = (b: OpenBill) => [docNo("purchase", b.purchase_no), b.supplier_invoice_no].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader
        title={s.is_active ? s.name : <span className="inline-flex flex-wrap items-center gap-2">{s.name} <Badge variant="muted">{t("inactive")}</Badge></span>}
        backHref="/suppliers"
        backLabel={t("title")}
        description={[s.phone, s.address, s.payment_terms_days === null ? null : t("termsDays", { days: s.payment_terms_days })].filter(Boolean).join(" · ")}
        actions={
          <>
            <EditSupplierButton shopId={ctx.shop.id} supplier={s} />
            <SupplierAdjustmentButton supplier={s} />
          </>
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* On a phone what is owed, and paying it, come before the history. */}
        <Section title={due > 0 ? t("toPay") : tc("balance")} className="xl:sticky xl:top-20 xl:order-2">
          <div className="flex flex-col gap-4">
            <Sums items={[
              { label: t("youOwe"), value: formatBDT(Math.max(0, due)), strong: true },
              ...(due < 0 ? [{ label: tc("advance"), value: formatBDT(-due) }] : []),
              ...(next ? [
                { label: open.length > 1 ? t("nextBill", { count: open.length }) : t("bill"), value: billName(next) },
                { label: t("payBy"), value: formatDate(next.due_date) },
              ] : []),
            ]} />
            <PaySupplierButton supplier={s} due={due} bill={next ? { name: billName(next), payBy: next.due_date } : null} />
            {due > 0 && aged && (
              <div className="flex flex-col gap-2 border-t pt-4">
                <h3 className="font-display text-sm font-medium">{t("ageing")}</h3>
                <Sums items={AGES.filter((k) => n(aged[`${k}_paisa`]) > 0).map((k) => ({
                  label: k === "not_due" ? td("notDue") : td(k), value: formatBDT(n(aged[`${k}_paisa`])),
                }))} />
              </div>
            )}
          </div>
        </Section>
        <div className="min-w-0 xl:order-1">
          <FilterBar keys={["type", "from", "to"]} meta={tc("rows", { count: rows.length })}
            note={all.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}>
            <SelectFilter label={tc("show")} paramName="type" value={type} allLabel={tc("all")}
              options={TYPES.map((v) => ({ value: v, label: t(`type.${v}` as never) }))} />
            <PeriodFilter from={from} to={to} optional />
          </FilterBar>
          <DataList
            rows={rows}
            rowKey={(r) => r.id}
            empty={all.length > 0 ? <EmptyState title={from || to ? tc("noEntriesInDates") : tc("noMatch")} action={<ShowAllDates />} /> : <EmptyState title={t("ledgerEmpty")} />}
            mobile={(r) => ({
              title: what(r),
              subtitle: formatDate(r.entry_at),
              right: <Money paisa={n(r.amount_paisa)} signed tone="plain" />,
              rightSub: <span>{t("youOwe")} {owes(r)}</span>,
            })}
            columns={[
              { key: "when", header: tc("date"), className: "whitespace-nowrap", cell: (r) => formatDate(r.entry_at) },
              { key: "what", header: t("what"), cell: what },
              {
                key: "purchase", header: t("type.purchase"), className: "whitespace-nowrap",
                cell: (r) => {
                  const p = purchaseOf(r);
                  return p ? <Link href={`/purchases/${p.id}`} className="font-display font-medium underline underline-offset-4">{docNo("purchase", p.purchase_no)}</Link> : "—";
                },
              },
              { key: "bill", header: t("bill"), align: "right", cell: (r) => (n(r.amount_paisa) > 0 ? <Money paisa={n(r.amount_paisa)} /> : null) },
              { key: "paid", header: tc("paid"), align: "right", cell: (r) => (n(r.amount_paisa) < 0 ? <Money paisa={-n(r.amount_paisa)} /> : null) },
              { key: "owe", header: t("youOwe"), align: "right", cell: owes },
            ]}
          />
        </div>
      </div>
    </>
  );
}
