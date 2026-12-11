import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { formatDateTime } from "@/lib/dates";
import { DataList } from "./data-list";
import { EmptyState } from "./empty-state";
import { Money } from "./money";

export type LedgerRow = {
  id: string | null; entry_at: string; type: string; note: string | null; ref_table: string | null; ref_id: string | null;
  amount_paisa: number; balance_paisa: number; is_opening: boolean; seq: number;
};

/** PY2/PY3: running-balance ledger, identical for the depot and the shop. */
export async function LedgerView({ rows }: { rows: LedgerRow[] }) {
  const t = await getTranslations("ledger");
  const tc = await getTranslations("common");
  const label = (r: LedgerRow) => (r.is_opening ? t("opening") : `${t(`type.${r.type}` as never)}${r.note ? ` · ${r.note}` : ""}`);
  const docLink = (r: LedgerRow) => {
    if (!r.ref_id) return null;
    const href = r.ref_table === "shop_payments" ? `/print/payment/${r.ref_id}`
      : r.ref_table === "depot_invoices" ? `/invoices/${r.ref_id}`
      : r.ref_table === "shop_returns" ? `/returns/${r.ref_id}` : null;
    if (!href) return null;
    return (
      <Link href={href} target={r.ref_table === "shop_payments" ? "_blank" : undefined} className="text-xs text-info-text underline-offset-2 hover:underline print:hidden">
        {r.ref_table === "shop_payments" ? t("printReceipt") : t("openDoc")}
      </Link>
    );
  };
  return (
    <DataList
      rows={rows}
      rowKey={(r) => String(r.seq)}
      empty={<EmptyState title={t("empty")} />}
      mobile={(r) => ({
        title: label(r),
        subtitle: formatDateTime(r.entry_at),
        right: r.is_opening ? undefined : <Money paisa={r.amount_paisa} signed />,
        rightSub: <span>{tc("balance")} <Money paisa={r.balance_paisa} /></span>,
      })}
      columns={[
        { key: "date", header: tc("date"), cell: (r) => formatDateTime(r.entry_at) },
        { key: "details", header: tc("details"), cell: (r) => <span className="flex items-center gap-2">{label(r)} {docLink(r)}</span> },
        { key: "charge", header: t("charge"), align: "right", cell: (r) => (r.amount_paisa > 0 ? <Money paisa={r.amount_paisa} /> : "") },
        { key: "credit", header: t("credit"), align: "right", cell: (r) => (r.amount_paisa < 0 ? <Money paisa={-r.amount_paisa} /> : "") },
        { key: "balance", header: tc("balance"), align: "right", cell: (r) => <Money paisa={r.balance_paisa} className="font-semibold" /> },
      ]}
    />
  );
}
