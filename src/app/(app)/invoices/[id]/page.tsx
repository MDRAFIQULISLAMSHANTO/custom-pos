import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap } from "@/lib/data";
import { getDates } from "@/lib/server-dates";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Facts, Section } from "@/components/app/card-section";
import { StatusBadge } from "@/components/app/status-badge";
import { PrintButton } from "@/components/app/print-button";
import { Notice } from "@/components/app/notice";
import { docNo } from "@/lib/doc-no";
import { InvoiceStatus } from "../invoice-status";
import { CancelInvoiceButton, ChallanButton } from "./invoice-actions";
import { ConfirmReceipt } from "./confirm-receipt";
import { SettleShortage } from "@/components/app/settle-shortage";

export type InvoiceItem = {
  id: string; product_id: string; qty: number; received_qty: number | null; unit_price_paisa: number; line_total_paisa: number;
  products: { name: string; barcode: string | null } | null;
};
type Shortage = { id: string; invoice_item_id: string; qty: number; resolution: string | null; resolution_reason: string | null; checking_reason: string | null; checking_owner: string | null; resend_invoice_id: string | null; products: { name: string } | null };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("invoices");
  const { formatDate, formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const ts = await getTranslations("shortage");
  const { id } = await params;
  const supabase = await db();
  const [{ data: inv }, { data: items }, { data: shortages }, people] = await Promise.all([
    supabase.from("depot_invoices").select("*, shops!depot_invoices_shop_id_fkey(name, type)").eq("id", id).maybeSingle(),
    supabase.from("depot_invoice_items").select("id, product_id, qty, received_qty, unit_price_paisa, line_total_paisa, products(name, barcode)").eq("invoice_id", id).order("id"),
    supabase.from("invoice_shortages").select("id, invoice_item_id, qty, resolution, resolution_reason, checking_reason, checking_owner, resend_invoice_id, products(name)").eq("invoice_id", id).order("created_at").order("id"),
    getProfilesMap(),
  ]);
  if (!inv) notFound();
  const rows = (items ?? []) as unknown as InvoiceItem[];
  const shortageRows = (shortages ?? []) as unknown as Shortage[];
  const canConfirm = ctx.role === "shop_admin" && inv.shop_id === ctx.shop.id && inv.status === "sent";
  const shop = inv.shops as unknown as { name: string; type: string } | null;

  const depotUser = ctx.role === "depot_admin";
  const units = rows.reduce((a, r) => a + r.qty, 0);
  const missing = shortageRows.reduce((a, s) => a + s.qty, 0);
  const { data: due } = canConfirm
    ? await supabase.rpc("shop_dues").eq("shop_id", inv.shop_id).maybeSingle<{ due_paisa: number }>()
    : { data: null };
  const reason = ["wrongShop", "wrongGoods", "shopAsked"].includes(inv.cancel_reason) ? t(`reasons.${inv.cancel_reason}` as never) : inv.cancel_reason;

  return (
    <>
      <PageHeader
        title={docNo("invoice", inv.invoice_no)}
        description={depotUser ? t("toShopOn", { shop: shop?.name ?? "", date: formatDateTime(inv.created_at) }) : t("fromDepotOn", { date: formatDateTime(inv.created_at) })}
        backHref="/invoices"
        backLabel={t("title")}
        actions={
          <>
            {depotUser && inv.status === "sent" && <CancelInvoiceButton id={inv.id} no={inv.invoice_no} shop={shop?.name ?? ""} units={units} />}
            <ChallanButton
              id={inv.id} no={inv.invoice_no} shop={shop?.name ?? ""} date={formatDate(inv.created_at)}
              items={rows.map((r) => ({ id: r.id, name: r.products?.name ?? "—", qty: r.qty, unitPaisa: r.unit_price_paisa, totalPaisa: r.line_total_paisa }))}
            />
            <PrintButton href={`/print/invoice/${inv.id}`} label={t("printInvoice")} />
          </>
        }
      />
      {inv.status === "cancelled" && (
        <Notice tone="warning" className="mb-4">
          {t("cancelledOn", { date: formatDateTime(inv.cancelled_at), name: people.get(inv.cancelled_by) ?? "—", reason: reason ?? "—" })} {t("goodsWere", { place: inv.cancel_goods_at ?? "depot" })}
        </Notice>
      )}
      {depotUser && inv.status === "sent" && inv.billing_mode === "on_arrival" && <Notice className="mb-4">{t("reservedNote")}</Notice>}
      <Facts
        items={[
          { label: tc("status"), value: <InvoiceStatus status={inv.status} missing={missing} forShop={!depotUser} /> },
          { label: t("billingMode"), value: t(`billing.${inv.billing_mode}` as never) },
          { label: t("ordered"), value: <Money paisa={inv.total_paisa} /> },
          { label: t("receivedTotal"), value: <Money paisa={inv.received_total_paisa} /> },
        ]}
      >
        {inv.received_at && (
          <div className="col-span-full text-muted-foreground">{t("receivedBy", { date: formatDateTime(inv.received_at), name: people.get(inv.received_by) ?? "—" })}</div>
        )}
        {inv.source_invoice_id && (
          <div className="col-span-full"><Link href={`/invoices/${inv.source_invoice_id}`} className="underline">{ts("sentForMissing")}</Link></div>
        )}
        {inv.note && <div className="col-span-full"><dt className="meta-label">{tc("note")}</dt><dd>{inv.note}</dd></div>}
      </Facts>

      {canConfirm ? (
        <ConfirmReceipt invoiceId={inv.id} items={rows} owes={Number(due?.due_paisa ?? 0)} billed={inv.billing_mode === "on_arrival"} />
      ) : (
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          mobile={(r) => ({
            title: r.products?.name ?? "—",
            subtitle: `${t("ordered")} ${r.qty}${r.received_qty !== null ? ` · ${t("received")} ${r.received_qty}` : ""}`,
            right: <Money paisa={r.line_total_paisa} />,
          })}
          columns={[
            { key: "name", header: tc("product"), cell: (r) => r.products?.name ?? "—" },
            { key: "qty", header: t("ordered"), align: "right", cell: (r) => r.qty },
            { key: "recv", header: t("accepted"), align: "right", cell: (r) => r.received_qty ?? "—" },
            { key: "price", header: t("unitPrice"), align: "right", cell: (r) => <Money paisa={r.unit_price_paisa} /> },
            { key: "total", header: tc("total"), align: "right", cell: (r) => <Money paisa={r.line_total_paisa} /> },
          ]}
          footer={<span className="flex justify-between"><span>{tc("total")}</span><Money paisa={inv.total_paisa} /></span>}
        />
      )}

      {shortageRows.length > 0 && (
        <Section title={t("shortages")} className="mt-4" bodyClassName="p-0">
          <ul className="divide-y">
            {shortageRows.map((s) => (
              <li key={s.id} className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-6">
                <div className="flex flex-col">
                  <span className="text-sm font-medium">{s.products?.name}</span>
                  <span className={s.resolution ? "text-xs text-muted-foreground" : "text-xs text-warning-text"}>{t("shortageQty", { count: s.qty })}</span>
                  {s.resolution_reason && <span className="text-xs text-muted-foreground">{ts(`reasons.${s.resolution_reason}` as never)}</span>}
                  {s.checking_reason && (
                    <span className="text-xs text-muted-foreground">
                      {ts("checkingLine", { reason: ts(`reasons.${s.checking_reason}` as never), owner: s.checking_owner === "shop" ? (shop?.name ?? "") : ts("owner.depot") })}
                    </span>
                  )}
                  {s.resend_invoice_id && <Link href={`/invoices/${s.resend_invoice_id}`} className="text-xs underline">{ts("newDelivery")}</Link>}
                </div>
                {s.resolution ? (
                  <StatusBadge status={s.resolution} />
                ) : ctx.role === "depot_admin" ? (
                  <SettleShortage shortageId={s.id} product={s.products?.name ?? ""} shop={shop?.name ?? ""} qty={s.qty} />
                ) : (
                  <StatusBadge status={s.checking_reason ? "checking" : "pending"} />
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
