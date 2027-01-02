import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/data";
import { docNote } from "@/lib/doc-no";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { Facts } from "./card-section";
import { DataList } from "./data-list";
import { EmptyState } from "./empty-state";
import { Money } from "./money";

export type LedgerRow = {
  id: string | null; entry_at: string; type: string; note: string | null; ref_table: string | null; ref_id: string | null;
  amount_paisa: number; balance_paisa: number; is_opening: boolean; seq: number;
};

export const LEDGER_TYPES = ["invoice", "payment", "return", "adjustment"];

/** What the period began with, what moved it, and what it ended on. */
export async function LedgerSums({ rows }: { rows: LedgerRow[] }) {
  const t = await getTranslations("ledger");
  const tc = await getTranslations("common");
  const sum = (test: (r: LedgerRow) => boolean) => rows.filter((r) => !r.is_opening && test(r)).reduce((a, r) => a + Number(r.amount_paisa), 0);
  const first = rows.find((r) => r.is_opening);
  const opening = first ? Number(first.balance_paisa) : 0;
  const goods = sum((r) => r.type === "invoice");
  const paid = sum((r) => r.type === "payment");
  const other = sum((r) => r.type !== "invoice" && r.type !== "payment");
  // Paid ahead is said in words, never as a minus.
  const balance = (v: number) => (v < 0 ? `${tc("advance")} ${formatBDT(-v)}` : formatBDT(v));
  return (
    <Facts items={[
      { label: t("opening"), value: balance(opening) },
      { label: t("goodsReceived"), value: formatBDT(goods) },
      { label: t("paid"), value: formatBDT(-paid) },
      ...(other !== 0 ? [{ label: t("returnsAndChanges"), value: formatBDT(other) }] : []),
      { label: t("closing"), value: balance(opening + goods + paid + other) },
    ]} />
  );
}

/** PY2/PY3: running-balance ledger, identical for the depot and the shop. */
export async function LedgerView({ rows: all, type }: { rows: LedgerRow[]; type?: string | null }) {
  const t = await getTranslations("ledger");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  // One kind of entry: the opening line is not one, and each balance stays the one after that entry.
  const rows = type ? all.filter((r) => !r.is_opening && r.type === type) : all;
  // A return's note holds the shop's own number; everywhere else it goes by `ref_no`.
  const returnIds = [...new Set(rows.flatMap((r) => (r.ref_table === "shop_returns" && r.ref_id ? [r.ref_id] : [])))];
  const { data: returns } = returnIds.length ? await (await db()).from("shop_returns").select("id, ref_no").in("id", returnIds.slice(0, 200)) : { data: [] };
  const refs = new Map((returns ?? []).map((r) => [r.id, Number(r.ref_no)]));
  const label = (r: LedgerRow) => (r.is_opening ? t("opening") : `${t(`type.${r.type}` as never)}${r.note ? ` · ${docNote(r.note, refs.get(r.ref_id ?? ""))}` : ""}`);
  const docLink = (r: LedgerRow) => {
    if (!r.ref_id) return null;
    const href = r.ref_table === "shop_payments" ? `/print/payment/${r.ref_id}`
      : r.ref_table === "depot_invoices" ? `/invoices/${r.ref_id}`
      : r.ref_table === "shop_returns" ? `/returns/${r.ref_id}` : null;
    if (!href) return null;
    return (
      <Link href={href} target={r.ref_table === "shop_payments" ? "_blank" : undefined} className="text-xs underline decoration-line-strong underline-offset-4 hover:decoration-foreground print:hidden">
        {r.ref_table === "shop_payments" ? t("printReceipt") : t("openDoc")}
      </Link>
    );
  };
  return (
    <DataList
      rows={rows}
      rowKey={(r) => String(r.seq)}
      empty={<EmptyState title={type ? tc("noMatch") : t("empty")} />}
      mobile={(r) => ({
        title: label(r),
        subtitle: formatDateTime(r.entry_at),
        right: r.is_opening ? undefined : <Money paisa={r.amount_paisa} signed />,
        rightSub: <span>{r.balance_paisa < 0 ? tc("advance") : tc("balance")} <Money paisa={Math.abs(r.balance_paisa)} /></span>,
      })}
      columns={[
        { key: "date", header: tc("date"), className: "whitespace-nowrap", cell: (r) => formatDateTime(r.entry_at) },
        { key: "details", header: t("entryType"), cell: (r) => <span className="flex items-center gap-2">{label(r)} {docLink(r)}</span> },
        { key: "change", header: t("change"), align: "right", cell: (r) => (r.is_opening ? "" : <Money paisa={r.amount_paisa} signed tone="plain" />) },
        { key: "balance", header: tc("balance"), align: "right", cell: (r) => r.balance_paisa < 0 ? <span className="whitespace-nowrap">{tc("advance")} <Money paisa={-r.balance_paisa} /></span> : <Money paisa={r.balance_paisa} className="font-semibold" /> },
      ]}
    />
  );
}
