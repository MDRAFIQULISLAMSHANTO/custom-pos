import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { AutoPrint } from "../../auto-print";

/** Feedback 11: an 80mm gift voucher slip to hand to the customer. */
export default async function VoucherPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations("vouchers");
  const { id } = await params;
  const supabase = await db();
  const { data } = await supabase
    .from("vouchers")
    .select("code, amount_paisa, expires_on, created_at, shops(name, address, phone)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const shop = data.shops as unknown as { name: string; address: string | null; phone: string | null };
  return (
    <>
      <style>{`@page { size: 80mm auto; margin: 0; } @media print { html, body { width: 80mm; } }`}</style>
      <div className="mx-auto w-[72mm] px-[2mm] py-[4mm] text-center font-sans text-[12px] leading-[1.4]">
        <p className="font-display text-[16px] leading-[20px] font-bold">{shop.name}</p>
        {shop.address && <p className="text-[11px]">{shop.address}</p>}
        {shop.phone && <p className="text-[11px] tabular-nums">{shop.phone}</p>}
        <div className="my-2 border-t border-black" />
        <p className="text-[13px] font-semibold tracking-wide uppercase">{t("slipTitle")}</p>
        <p className="my-1 font-display text-[26px] leading-[30px] font-extrabold tabular-nums">{formatBDT(data.amount_paisa)}</p>
        <div className="mx-auto my-2 w-fit rounded border-2 border-dashed border-black px-3 py-1.5">
          <p className="text-[10px]">{t("code")}</p>
          <p className="font-mono text-[22px] leading-[26px] font-bold tracking-[0.25em]">{data.code}</p>
        </div>
        <p className="text-[11px]">{data.expires_on ? t("validUntil", { date: formatDate(data.expires_on) }) : t("noExpiry")}</p>
        <div className="my-2 border-t border-black/40" />
        <p className="text-[11px]">{t("slipRules")}</p>
        <p className="mt-1 text-[10px]">{t("issuedOnDate", { date: formatDate(data.created_at) })}</p>
      </div>
      <AutoPrint />
    </>
  );
}
