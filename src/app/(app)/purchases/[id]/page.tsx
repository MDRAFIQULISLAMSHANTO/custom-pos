import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap, rpc } from "@/lib/data";
import { docNo } from "@/lib/doc-no";
import { getDates } from "@/lib/server-dates";
import { formatBDT } from "@/lib/money";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/card-section";
import { Notice } from "@/components/app/notice";
import { PrintButton } from "@/components/app/print-button";
import { Sums } from "@/components/app/sums";
import { Button } from "@/components/ui/button";
import { VoidPurchaseButton } from "./void-button";

type Item = { id: string; qty: number; unit_cost_paisa: number; line_total_paisa: number; products: { name: string; barcode: string | null } | null };
type OpenBill = { purchase_id: string; outstanding_paisa: number; due_date: string };

/** Far enough ahead to bring every open bill. */
const ALL_OPEN = 36_500;

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("purchases");
  const { formatDate } = await getDates();
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: p }, { data: items }, people, bills] = await Promise.all([
    supabase.from("purchases").select("*").eq("id", id).maybeSingle(),
    supabase.from("purchase_items").select("id, qty, unit_cost_paisa, line_total_paisa, products(name, barcode)").eq("purchase_id", id),
    getProfilesMap(),
    ctx.shop.type === "partnership" ? null : rpc<OpenBill[]>("supplier_bills_due", { p_shop_id: ctx.shop.id, p_days: ALL_OPEN }),
  ]);
  if (!p) notFound();
  const rows = (items ?? []) as unknown as Item[];
  const own = p.shop_id === ctx.shop.id;
  const bill = (bills ?? []).find((b) => b.purchase_id === id);
  const owed = Number(bill?.outstanding_paisa ?? 0);
  return (
    <>
      <PageHeader
        title={docNo("purchase", p.purchase_no)}
        description={t("receivedBy", { date: formatDate(p.received_on ?? p.created_at), name: people.get(p.created_by) ?? "—" })}
        backHref="/purchases"
        backLabel={t("title")}
        actions={<><PrintButton />{!p.voided_at && own && <VoidPurchaseButton id={p.id} no={docNo("purchase", p.purchase_no)} />}</>}
      />
      {p.voided_at && (
        <Notice tone="danger" className="mb-4">{t("voidedOn", { date: formatDate(p.voided_at), reason: p.void_reason ?? "—" })}</Notice>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px] print:block">
        <div className="min-w-0">
          <DataList
            rows={rows}
            rowKey={(r) => r.id}
            footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={p.total_paisa} /></span>}
            mobile={(r) => ({ title: r.products?.name ?? "—", subtitle: `${r.qty} × ${formatBDT(r.unit_cost_paisa)}`, right: <Money paisa={r.line_total_paisa} /> })}
            columns={[
              { key: "name", header: tc("product"), cell: (r) => r.products?.name ?? "—" },
              { key: "barcode", header: tc("barcode"), cell: (r) => r.products?.barcode ?? "—" },
              { key: "qty", header: tc("qty"), align: "right", cell: (r) => r.qty },
              { key: "cost", header: t("unitCost"), align: "right", cell: (r) => <Money paisa={r.unit_cost_paisa} /> },
              { key: "total", header: tc("total"), align: "right", cell: (r) => <Money paisa={r.line_total_paisa} /> },
            ]}
          />
        </div>
        <Section title={t("payment")} className="print:mt-4">
          <div className="flex flex-col gap-4">
            <Sums items={[
              { label: t("supplier"), value: p.supplier_id && own ? <Link href={`/suppliers/${p.supplier_id}`} className="underline underline-offset-4">{p.supplier_name}</Link> : (p.supplier_name ?? "—") },
              { label: t("supplierInvoice"), value: p.supplier_invoice_no ?? "—" },
              { label: t("billTotal"), value: formatBDT(p.total_paisa), strong: true },
              ...(own && !p.voided_at ? [
                { label: t("paidSoFar"), value: formatBDT(Number(p.total_paisa) - owed) },
                { label: t("stillOwed"), value: formatBDT(owed), strong: true },
                ...(bill ? [{ label: t("payByFact"), value: formatDate(bill.due_date) }] : []),
              ] : []),
            ]} />
            {p.note && <p className="text-sm text-muted-foreground wrap-anywhere">{tc("note")}: {p.note}</p>}
            {owed > 0 && p.supplier_id && !p.voided_at && own && (
              <Button asChild className="w-full print:hidden"><Link href={`/suppliers/${p.supplier_id}`}>{t("paySupplier")}</Link></Button>
            )}
          </div>
        </Section>
      </div>
    </>
  );
}
