import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { getContext } from "@/lib/session";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { getPaper } from "@/lib/paper";
import { AutoPrint } from "../../auto-print";
import { Roll } from "../../roll";

type Item = { id: string; product_name: string; qty: number; unit_price_paisa: number; line_total_paisa: number; discount_paisa: number; is_incentive: boolean };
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

/** SL5: thermal receipt on 80 mm paper, or 58 mm where the printer is the small one. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  const t = await getTranslations("print");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const paper = await getPaper();
  const [{ data: sale }, { data: items }, { data: payments }, { data: accountPay }] = await Promise.all([
    supabase.from("sales").select("*, customers(name, phone), shops(name, address, phone)").eq("id", id).maybeSingle(),
    supabase.from("sale_items").select("id, product_name, qty, unit_price_paisa, line_total_paisa, discount_paisa, is_incentive").eq("sale_id", id).order("created_at"),
    supabase.from("sale_payments").select("id, method, amount_paisa, cash_received_paisa, change_paisa, reference").eq("sale_id", id),
    supabase.from("customer_payments").select("receipt_no, method, amount_paisa").eq("sale_id", id).maybeSingle(),
  ]);
  if (!sale) notFound();
  // Feedback 4: the receipt names who served, with their staff code.
  const { data: staff } = await supabase.from("profiles").select("display_name, username").eq("user_id", sale.staff_id).maybeSingle();
  const shop = sale.shops as unknown as { name: string; address: string | null; phone: string | null };
  const customer = sale.customers as unknown as { name: string; phone: string } | null;
  const lines = (items ?? []) as Item[];
  const paid = (payments ?? []) as Payment[];
  const cash = paid.find((p) => p.method === "cash");

  // What is still owed matters more on a khata receipt than the bill itself. The
  // bill, its due and any account payment share one transaction, so one created_at:
  // the balance before is everything earlier, the balance after includes them.
  let before: number | null = null;
  let after: number | null = null;
  if (sale.customer_id) {
    const { data: entries } = await supabase.from("customer_ledger_entries").select("amount_paisa, created_at")
      .eq("customer_id", sale.customer_id).lte("created_at", sale.created_at);
    const rows = (entries ?? []) as { amount_paisa: number; created_at: string }[];
    const at = new Date(sale.created_at).getTime();
    before = rows.filter((e) => new Date(e.created_at).getTime() < at).reduce((a, e) => a + Number(e.amount_paisa), 0);
    after = rows.reduce((a, e) => a + Number(e.amount_paisa), 0);
  }
  const showBalance = before !== null && after !== null && (before !== 0 || after !== 0);
  const account = accountPay as { receipt_no: number; method: string; amount_paisa: number } | null;

  return (
    <>
      <Roll paper={paper}>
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
        <p className="text-[11px]">{t("cashierCode", { name: staff?.display_name ?? ctx.displayName, code: staff?.username ?? ctx.username })}</p>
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
                  {/* At the list price: a promo comes off the bill below, in one line. */}
                  {i.is_incentive ? tc("free") : formatBDT(Number(i.line_total_paisa) + Number(i.discount_paisa))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {Number(sale.discount_paisa) > 0 && (
          <>
            <Rule />
            <Row label={t("subtotal")} value={formatBDT(Number(sale.total_paisa) + Number(sale.discount_paisa))} />
            <Row label={t("promo", { code: sale.promo_code ?? "" })} value={formatBDT(-Number(sale.discount_paisa))} />
          </>
        )}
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

        {showBalance && before !== null && after !== null && (
          <>
            <Rule heavy />
            {before !== 0 && <Row label={before > 0 ? t("previousDue") : t("previousCredit")} value={formatBDT(Math.abs(before))} />}
            {account && (
              <Row
                label={`${t("paidToAccount", { no: account.receipt_no })} · ${tc(`paymentMethod.${account.method}` as never)}`}
                value={formatBDT(account.amount_paisa)}
              />
            )}
            <Row label={after >= 0 ? t("balanceAfter") : t("creditAfter")} value={formatBDT(Math.abs(after))} strong />
          </>
        )}

        <Rule />
        <p className="text-center text-[11px]">{t("thanks")}</p>
      </Roll>
      <AutoPrint paper={paper} />
    </>
  );
}
