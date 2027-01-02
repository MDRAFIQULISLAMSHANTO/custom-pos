import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { getPaper } from "@/lib/paper";
import { AutoPrint } from "../../auto-print";
import { Roll } from "../../roll";

/** Feedback 11: a gift voucher slip to hand to the customer, on the receipt printer. */
export default async function VoucherPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations("vouchers");
  const { formatDate } = await getDates();
  const { id } = await params;
  const supabase = await db();
  const paper = await getPaper();
  const { data } = await supabase
    .from("vouchers")
    .select("code, amount_paisa, expires_on, created_at, shops(name, address, phone)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const shop = data.shops as unknown as { name: string; address: string | null; phone: string | null };
  return (
    <>
      <Roll paper={paper} className="text-center">
        <p className="font-display text-[16px] leading-[20px] font-bold">{shop.name}</p>
        {shop.address && <p className="text-[11px]">{shop.address}</p>}
        {shop.phone && <p className="text-[11px] tabular-nums">{shop.phone}</p>}
        <div className="my-2 border-t border-black" />
        <p className="text-[13px] font-semibold tracking-wide uppercase">{t("slipTitle")}</p>
        <p className="my-1 font-display text-[26px] leading-[30px] font-extrabold tabular-nums">{formatBDT(data.amount_paisa)}</p>
        <div className="mx-auto my-2 w-fit rounded border-2 border-dashed border-black px-3 py-1.5">
          <p className="text-[10px]">{t("code")}</p>
          <p className={`font-mono leading-[26px] font-bold ${paper === 58 ? "text-[17px] tracking-[0.15em]" : "text-[22px] tracking-[0.25em]"}`}>{data.code}</p>
        </div>
        <p className="text-[11px]">{data.expires_on ? t("validUntil", { date: formatDate(data.expires_on) }) : t("noExpiry")}</p>
        <div className="my-2 border-t border-black/40" />
        <p className="text-[11px]">{t("slipRules")}</p>
        <p className="mt-1 text-[10px]">{t("issuedOnDate", { date: formatDate(data.created_at) })}</p>
      </Roll>
      <AutoPrint paper={paper} />
    </>
  );
}
