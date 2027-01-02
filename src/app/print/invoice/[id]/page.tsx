import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { A4, A4Table } from "../../a4";
import { AutoPrint } from "../../auto-print";

type Item = { id: string; qty: number; received_qty: number | null; unit_price_paisa: number; line_total_paisa: number; products: { name: string; barcode: string | null } | null };

export default async function InvoicePrint({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations("print");
  const { formatDateTime } = await getDates();
  const ti = await getTranslations("invoices");
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: inv }, { data: items }] = await Promise.all([
    supabase.from("depot_invoices").select("*, shop:shops!depot_invoices_shop_id_fkey(name, address, phone), depot:shops!depot_invoices_depot_shop_id_fkey(name, address, phone)").eq("id", id).maybeSingle(),
    supabase.from("depot_invoice_items").select("id, qty, received_qty, unit_price_paisa, line_total_paisa, products(name, barcode)").eq("invoice_id", id).order("id"),
  ]);
  if (!inv) notFound();
  const shop = inv.shop as unknown as { name: string; address: string | null; phone: string | null };
  const depot = inv.depot as unknown as { name: string; address: string | null; phone: string | null };
  const rows = (items ?? []) as unknown as Item[];
  return (
    <>
      <A4
        title={`${t("invoice")} #${inv.invoice_no}`}
        printedLabel={tc("printedAt", { time: "" })}
        subtitle={<p>{depot.address} · {depot.phone}</p>}
        party={
          <div className="mb-4 grid grid-cols-2 gap-4">
            <div><p className="font-semibold">{t("invoiceTo")}</p><p>{shop.name}</p><p>{shop.address}</p><p>{shop.phone}</p></div>
            <div className="text-right"><p>{formatDateTime(inv.created_at)}</p><p>{ti(`billing.${inv.billing_mode}` as never)}</p><p>{tc("status")}: {inv.status}</p></div>
          </div>
        }
      >
        <A4Table
          head={["#", tc("product"), tc("barcode"), ti("ordered"), ti("received"), ti("unitPrice"), tc("total")]}
          rows={rows.map((r, i) => [i + 1, r.products?.name, r.products?.barcode ?? "", r.qty, r.received_qty ?? "", formatBDT(r.unit_price_paisa), formatBDT(r.line_total_paisa)])}
          foot={["", tc("total"), "", rows.reduce((a, r) => a + r.qty, 0), "", "", formatBDT(inv.total_paisa)]}
        />
        {inv.note && <p className="mt-3">{tc("note")}: {inv.note}</p>}
        <div className="mt-16 grid grid-cols-2 gap-12">
          <p className="border-t border-black pt-1">{depot.name}</p>
          <p className="border-t border-black pt-1 text-right">{t("signature")}</p>
        </div>
      </A4>
      <AutoPrint />
    </>
  );
}
