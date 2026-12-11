import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db, getProfilesMap } from "@/lib/data";
import { getContext } from "@/lib/session";
import { formatBDT } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { AutoPrint } from "../../auto-print";

type Item = { id: string; product_name: string; qty: number; unit_price_paisa: number; line_total_paisa: number; is_incentive: boolean };
type Payment = { id: string; method: string; amount_paisa: number; cash_received_paisa: number | null; change_paisa: number | null; reference: string | null };

/** A hairline, not a row of dashes: thermal paper renders a rule more cleanly. */
function Rule({ heavy = false }: { heavy?: boolean }) {
  return <div className={heavy ? "my-1.5 border-t border-black" : "my-1.5 border-t border-black/40"} />;
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <p className={`flex justify-between gap-2 ${strong ? "font-bold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums whitespace-nowrap">{value}</span>
    </p>
  );
}

/** SL5: 80mm thermal receipt. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  const t = await getTranslations("print");
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: sale }, { data: items }, { data: payments }, people] = await Promise.all([
    supabase.from("sales").select("*, customers(name, phone), shops(name, address, phone)").eq("id", id).maybeSingle(),
    supabase.from("sale_items").select("id, product_name, qty, unit_price_paisa, line_total_paisa, is_incentive").eq("sale_id", id).order("created_at"),
    supabase.from("sale_payments").select("id, method, amount_paisa, cash_received_paisa, change_paisa, reference").eq("sale_id", id),
    getProfilesMap(),
  ]);
  if (!sale) notFound();
  const shop = sale.shops as unknown as { name: string; address: string | null; phone: string | null };
  const customer = sale.customers as unknown as { name: string; phone: string } | null;
  const lines = (items ?? []) as Item[];
  const paid = (payments ?? []) as Payment[];
  const cash = paid.find((p) => p.method === "cash");

  // What is still owed matters more on a khata receipt than the bill itself, so
  // the running balance is read for any sale that went on credit.
  let balance: number | null = null;
  if (sale.customer_id && paid.some((p) => p.method === "due")) {
    const { data: dues } = await supabase.rpc("customer_dues", { p_shop_id: sale.shop_id });
    const row = ((dues ?? []) as { customer_id: string; due_paisa: number }[]).find((d) => d.customer_id === sale.customer_id);
    balance = row ? Number(row.due_paisa) : null;
  }

  return (
    <>
      <style>{`@page { size: 80mm auto; margin: 0; } @media print { html, body { width: 80mm; } }`}</style>
      <div className="mx-auto w-[72mm] px-[2mm] py-[4mm] font-sans text-[12px] leading-[1.4]">
        <div className="text-center">
          <p className="font-display text-[16px] leading-[20px] font-bold">{shop.name}</p>
          {shop.address && <p className="text-[11px]">{shop.address}</p>}
          {shop.phone && <p className="text-[11px] tabular-nums">{shop.phone}</p>}
        </div>

        <Rule />
        <p className="flex justify-between gap-2">
          <span className="font-mono font-semibold">{t("bill", { no: sale.bill_no })}</span>
          <span className="text-[11px] whitespace-nowrap">{formatDateTime(sale.created_at)}</span>
        </p>
        <p className="text-[11px]">{t("cashier", { name: people.get(sale.staff_id) ?? ctx.displayName })}</p>
        <p className="text-[11px]">{t("customer", { name: customer ? `${customer.name} · ${customer.phone}` : t("walkIn") })}</p>
        {sale.price_type === "wholesale" && <p className="text-[11px] font-semibold">{t("wholesale")}</p>}

        <Rule />
        <table className="w-full">
          <tbody>
            {lines.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="py-[2px] pr-2">
                  <span className="font-medium">{i.product_name}</span>
                  <br />
                  {/* The unit price has to stay readable: a customer checks the
                      rate, not just the line, before they pay. */}
                  <span className="text-[11px] tabular-nums">
                    {i.is_incentive ? t("gift") : `${i.qty} × ${formatBDT(i.unit_price_paisa)}`}
                  </span>
                </td>
                <td className="py-[2px] text-right tabular-nums whitespace-nowrap">
                  {i.is_incentive ? tc("free") : formatBDT(i.line_total_paisa)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <Rule heavy />
        <p className="flex items-baseline justify-between gap-2">
          <span className="font-display text-[14px] font-bold">{t("total")}</span>
          <span className="font-display text-[18px] leading-[22px] font-extrabold tabular-nums">{formatBDT(sale.total_paisa)}</span>
        </p>
        <p className="text-[11px]">{t("itemCount", { count: sale.items_qty })}</p>

        <Rule />
        {paid.map((p) => (
          <Row
            key={p.id}
            label={`${tc(`paymentMethod.${p.method}` as never)}${p.reference ? ` · ${p.reference}` : ""}`}
            value={formatBDT(p.amount_paisa)}
          />
        ))}
        {cash && cash.cash_received_paisa !== null && (
          <>
            <Row label={t("received")} value={formatBDT(cash.cash_received_paisa)} />
            <Row label={t("change")} value={formatBDT(cash.change_paisa ?? 0)} strong />
          </>
        )}

        {balance !== null && (
          <>
            <Rule heavy />
            <Row label={t("balanceAfter")} value={formatBDT(balance)} strong />
          </>
        )}

        <Rule />
        <p className="text-center text-[11px]">{t("thanks")}</p>
      </div>
      <AutoPrint />
    </>
  );
}
