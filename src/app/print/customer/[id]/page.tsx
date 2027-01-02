import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { A4, A4Table } from "../../a4";
import { AutoPrint } from "../../auto-print";

type Entry = { id: string; type: string; amount_paisa: number; method: string | null; note: string | null; created_at: string };

/** CU3: printable customer due statement. */
export default async function CustomerStatement({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations("print");
  const { formatDateTime } = await getDates();
  const tcu = await getTranslations("customers");
  const tc = await getTranslations("common");
  const { id } = await params;
  const supabase = await db();
  const [{ data: c }, { data: entries }] = await Promise.all([
    supabase.from("customers").select("*, shops(name, address, phone)").eq("id", id).maybeSingle(),
    supabase.from("customer_ledger_entries").select("id, type, amount_paisa, method, note, created_at").eq("customer_id", id).order("seq"),
  ]);
  if (!c) notFound();
  const shop = c.shops as unknown as { name: string; address: string | null; phone: string | null };
  const list = (entries ?? []) as Entry[];
  const balances = list.reduce<number[]>((acc, e, i) => [...acc, (acc[i - 1] ?? 0) + e.amount_paisa], []);
  const closing = balances.at(-1) ?? 0;
  const rows = list.map((e, i) => {
    return [formatDateTime(e.created_at), `${tcu(`entry.${e.type}` as never)}${e.method ? ` · ${tc(`paymentMethod.${e.method}` as never)}` : ""}${e.note ? ` · ${e.note}` : ""}`,
      e.amount_paisa > 0 ? formatBDT(e.amount_paisa) : "", e.amount_paisa < 0 ? formatBDT(-e.amount_paisa) : "", formatBDT(balances[i] ?? 0)];
  });
  return (
    <>
      <A4
        title={t("statement")}
        printedLabel={tc("printedAt", { time: "" })}
        subtitle={<p>{shop.name} · {shop.address} · {shop.phone}</p>}
        party={<div className="mb-4"><p className="font-semibold">{c.name}</p><p>{c.phone}{c.address ? ` · ${c.address}` : ""}</p></div>}
      >
        <A4Table head={[tc("date"), tc("details"), tc("due"), tc("paid"), tc("balance")]} rows={rows} foot={["", closing < 0 ? t("creditAfter") : t("closing"), "", "", formatBDT(Math.abs(closing))]} />
      </A4>
      <AutoPrint />
    </>
  );
}
