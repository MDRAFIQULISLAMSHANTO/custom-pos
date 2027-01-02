import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { A4 } from "../../a4";
import { AutoPrint } from "../../auto-print";

/** PY1: receipt for a payment the depot received from a shop. */
export default async function PaymentReceipt({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations("print");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const { data: p } = await supabase.from("shop_payments").select("*, shops(name, address, phone)").eq("id", id).maybeSingle();
  if (!p) notFound();
  const shop = p.shops as unknown as { name: string; address: string | null; phone: string | null };
  return (
    <>
      <A4
        title={t("paymentReceipt", { no: p.payment_no })}
        printedLabel={tc("printedAt", { time: "" })}
        party={<div className="mb-6"><p className="font-semibold">{t("receivedFrom")}</p><p>{shop.name}</p><p>{shop.address} · {shop.phone}</p></div>}
      >
        <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
          <dt>{tc("date")}</dt><dd className="text-right">{formatDateTime(p.received_at)}</dd>
          <dt>{tc("method")}</dt><dd className="text-right">{tc(`paymentMethod.${p.method}` as never)}</dd>
          <dt>{tc("reference")}</dt><dd className="text-right font-mono">{p.reference ?? "—"}</dd>
          <dt className="text-[15px] font-bold">{tc("amount")}</dt><dd className="text-right text-[15px] font-bold tabular-nums">{formatBDT(p.amount_paisa)}</dd>
        </dl>
        <div className="mt-20 grid grid-cols-2 gap-12">
          <p className="border-t border-black pt-1">{t("receivedBySignature")}</p>
        </div>
      </A4>
      <AutoPrint />
    </>
  );
}
