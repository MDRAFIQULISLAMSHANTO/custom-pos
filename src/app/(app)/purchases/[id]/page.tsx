import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap } from "@/lib/data";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatBDT } from "@/lib/money";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Facts } from "@/components/app/card-section";
import { StatusBadge } from "@/components/app/status-badge";
import { PrintButton } from "@/components/app/print-button";
import { VoidPurchaseButton } from "./void-button";

type Item = { id: string; qty: number; unit_cost_paisa: number; line_total_paisa: number; products: { name: string; barcode: string | null } | null };

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("purchases");
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: p }, { data: items }, people] = await Promise.all([
    supabase.from("purchases").select("*").eq("id", id).maybeSingle(),
    supabase.from("purchase_items").select("id, qty, unit_cost_paisa, line_total_paisa, products(name, barcode)").eq("purchase_id", id),
    getProfilesMap(),
  ]);
  if (!p) notFound();
  const rows = (items ?? []) as unknown as Item[];
  const canVoid = !p.voided_at && p.shop_id === ctx.shop.id;
  return (
    <>
      <PageHeader
        title={t("number", { no: p.purchase_no })}
        description={`${formatDateTime(p.created_at)} · ${people.get(p.created_by) ?? "—"}`}
        backHref="/purchases"
        backLabel={t("title")}
        actions={<><PrintButton />{canVoid && <VoidPurchaseButton id={p.id} />}</>}
      />
      {p.voided_at && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-text">
          <StatusBadge status="voided" /> {t("voidedOn", { date: formatDate(p.voided_at), reason: p.void_reason ?? "" })}
        </div>
      )}
      <Facts
        items={[
          { label: t("supplier"), value: p.supplier_name ?? "—" },
          { label: t("supplierInvoice"), value: p.supplier_invoice_no ?? "—" },
          { label: tc("total"), value: <Money paisa={p.total_paisa} /> },
        ]}
      >
        {p.note && <div className="col-span-full"><dt className="meta-label">{tc("note")}</dt><dd>{p.note}</dd></div>}
      </Facts>
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={p.total_paisa} /></span>}
        mobile={(r) => ({ title: r.products?.name ?? "—", subtitle: `${r.qty} × ${formatBDT(r.unit_cost_paisa)}`, right: <Money paisa={r.line_total_paisa} /> })}
        columns={[
          { key: "name", header: tc("product"), cell: (r) => r.products?.name ?? "—" },
          { key: "barcode", header: tc("barcode"), cell: (r) => <span className="font-mono text-xs">{r.products?.barcode ?? "—"}</span> },
          { key: "qty", header: tc("qty"), align: "right", cell: (r) => r.qty },
          { key: "cost", header: t("unitCost"), align: "right", cell: (r) => <Money paisa={r.unit_cost_paisa} /> },
          { key: "total", header: tc("total"), align: "right", cell: (r) => <Money paisa={r.line_total_paisa} /> },
        ]}
      />
    </>
  );
}
