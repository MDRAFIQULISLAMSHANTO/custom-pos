import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { spanRange } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { param, type SearchParams } from "@/lib/params";
import { A4, A4Table } from "../../a4";
import { AutoPrint } from "../../auto-print";
import type { LedgerRow } from "@/components/app/ledger-view";

export default async function LedgerPrint({ params, searchParams }: { params: Promise<{ shopId: string }>; searchParams: SearchParams }) {
  const t = await getTranslations("print");
  const { formatDate } = await getDates();
  const tl = await getTranslations("ledger");
  const tc = await getTranslations("common");
  const { shopId } = await params;
  const sp = await searchParams;
  const from = param(sp, "from");
  const to = param(sp, "to");
  const range = from && to ? spanRange(from, to) : null;
  const supabase = await db();
  const [{ data: shop }, { data: rows }] = await Promise.all([
    supabase.from("shops").select("name, address, phone").eq("id", shopId).maybeSingle(),
    supabase.rpc("shop_ledger", { p_shop_id: shopId, p_from: range?.from.toISOString() ?? null, p_to: range?.to.toISOString() ?? null }),
  ]);
  if (!shop) notFound();
  const list = (rows ?? []) as LedgerRow[];
  const closing = list.at(-1)?.balance_paisa ?? 0;
  return (
    <>
      <A4
        title={t("ledger")}
        printedLabel={tc("printedAt", { time: "" })}
        party={<div className="mb-4"><p className="font-semibold">{shop.name}</p><p>{shop.address} · {shop.phone}</p>{from && to && <p>{formatDate(from)} – {formatDate(to)}</p>}</div>}
      >
        <A4Table
          head={[tc("date"), tc("details"), tl("charge"), tl("credit"), tc("balance")]}
          rows={list.map((r) => r.is_opening
            ? [formatDate(r.entry_at), t("opening"), "", "", formatBDT(r.balance_paisa)]
            : [formatDate(r.entry_at), `${tl(`type.${r.type}` as never)}${r.note ? ` · ${r.note}` : ""}`, r.amount_paisa > 0 ? formatBDT(r.amount_paisa) : "", r.amount_paisa < 0 ? formatBDT(-r.amount_paisa) : "", formatBDT(r.balance_paisa)])}
          foot={["", t("closing"), "", "", formatBDT(closing)]}
        />
      </A4>
      <AutoPrint />
    </>
  );
}
