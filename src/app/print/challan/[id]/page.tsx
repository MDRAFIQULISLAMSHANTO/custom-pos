import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { docNo } from "@/lib/doc-no";
import { formatBDT } from "@/lib/money";
import { param, type SearchParams } from "@/lib/params";
import { getDates } from "@/lib/server-dates";
import { A4, A4Table } from "../../a4";
import { AutoPrint } from "../../auto-print";

type Item = { id: string; qty: number; unit_price_paisa: number; line_total_paisa: number; products: { name: string; barcode: string | null; unit: string } | null };
type Place = { name: string; address: string | null; phone: string | null };

/** The delivery note that travels with the goods; prices only with `?prices=1`. */
export default async function ChallanPrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const t = await getTranslations("print");
  const ti = await getTranslations("invoices");
  const tc = await getTranslations("common");
  const { formatDate } = await getDates();
  const { id } = await params;
  const prices = param(await searchParams, "prices") === "1";
  const supabase = await db();
  const [{ data: inv }, { data: items }] = await Promise.all([
    supabase.from("depot_invoices").select("invoice_no, created_at, note, total_paisa, shop:shops!depot_invoices_shop_id_fkey(name, address, phone), depot:shops!depot_invoices_depot_shop_id_fkey(name, address, phone)").eq("id", id).maybeSingle(),
    supabase.from("depot_invoice_items").select("id, qty, unit_price_paisa, line_total_paisa, products(name, barcode, unit)").eq("invoice_id", id).order("id"),
  ]);
  if (!inv) notFound();
  const shop = inv.shop as unknown as Place;
  const depot = inv.depot as unknown as Place;
  const rows = (items ?? []) as unknown as Item[];
  return (
    <>
      <A4
        title={ti("challanTitle", { no: docNo("invoice", inv.invoice_no) })}
        printedLabel={tc("printedAt", { time: "" })}
        subtitle={<p>{[depot.address, depot.phone].filter(Boolean).join(" · ")}</p>}
        party={
          <div className="mb-4 grid grid-cols-2 gap-4">
            <div><p className="font-semibold">{ti("deliverTo")}</p><p>{shop.name}</p><p>{shop.address}</p><p>{shop.phone}</p></div>
            <div className="text-right"><p>{ti("sentOn")} {formatDate(inv.created_at)}</p></div>
          </div>
        }
      >
        <A4Table
          head={["#", tc("product"), tc("barcode"), tc("unit"), tc("quantity"), ...(prices ? [tc("price"), tc("total")] : [])]}
          rows={rows.map((r, i) => [i + 1, r.products?.name, r.products?.barcode ?? "", r.products?.unit ?? "", r.qty, ...(prices ? [formatBDT(r.unit_price_paisa), formatBDT(r.line_total_paisa)] : [])])}
          foot={["", tc("total"), "", "", rows.reduce((a, r) => a + r.qty, 0), ...(prices ? ["", formatBDT(inv.total_paisa)] : [])]}
        />
        {inv.note && <p className="mt-3">{tc("note")}: {inv.note}</p>}
        <div className="mt-16 grid grid-cols-3 gap-8">
          <p className="border-t border-black pt-1">{ti("signSent")}</p>
          <p className="border-t border-black pt-1">{ti("signDriver")}</p>
          <p className="border-t border-black pt-1">{t("signature")}</p>
        </div>
      </A4>
      <AutoPrint />
    </>
  );
}
