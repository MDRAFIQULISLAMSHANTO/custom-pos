import Link from "next/link";
import { Phone } from "@/components/icons";
import { getTranslations } from "next-intl/server";
import type { RawParams } from "@/lib/list-view";
import { formatBDT } from "@/lib/money";
import { Breakdown } from "./breakdown";
import { DataList } from "./data-list";
import { EmptyState } from "./empty-state";
import { Money } from "./money";

export type AgeingRow = {
  shop_id: string;
  shop_name: string;
  shop_phone: string | null;
  outstanding_paisa: number;
  not_due_paisa: number;
  d1_30_paisa: number;
  d31_60_paisa: number;
  d61_90_paisa: number;
  over_90_paisa: number;
  oldest_days: number;
};

const n = (v: unknown) => Number(v ?? 0);

/**
 * G1/G13: who owes what, by age, largest first -- and a tap-to-call link,
 * because collection happens on the phone.
 */
export async function DuesAgeing({ rows, advance = 0, sp }: {
  rows: AgeingRow[];
  /** What shops have paid ahead. It is not taken off what the others owe. */
  advance?: number;
  sp?: RawParams;
}) {
  const t = await getTranslations("dues");
  const tc = await getTranslations("common");
  const total = (k: keyof AgeingRow) => rows.reduce((a, r) => a + n(r[k]), 0);
  const outstanding = total("outstanding_paisa");
  const overSixty = total("d61_90_paisa") + total("over_90_paisa");

  if (rows.length === 0) return <EmptyState title={t("empty")} />;

  // Buckets are parts of one total, so they read as rows under it. As five
  // equal stat cards they claimed to be five separate headlines, and a
  // seven-figure amount at stat size clipped the card it sat in.
  const buckets = [
    { key: "not_due", label: t("notDue"), amount: total("not_due_paisa") },
    { key: "d1_30", label: t("d1_30"), amount: total("d1_30_paisa") },
    { key: "d31_60", label: t("d31_60"), amount: total("d31_60_paisa") },
    { key: "d61_90", label: t("d61_90"), amount: total("d61_90_paisa"), tone: "danger" as const },
    { key: "over_90", label: t("over_90"), amount: total("over_90_paisa"), tone: "danger" as const },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Breakdown
        className="md:max-w-md"
        title={t("title")}
        totalLabel={t("outstanding")}
        total={formatBDT(outstanding)}
        rows={buckets.map((b) => ({
          key: b.key,
          label: b.label,
          value: formatBDT(b.amount),
          // Age is the whole point of the table, so only the old money is red.
          tone: b.tone && b.amount > 0 ? b.tone : undefined,
        }))}
        footer={advance > 0 ? <><span>{t("advance")}</span><span className="money font-semibold">{formatBDT(advance)}</span></> : undefined}
        chip={overSixty > 0 ? { label: t("overSixty", { amount: formatBDT(overSixty) }), tone: "danger" } : undefined}
      />

      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => r.shop_id}
        href={(r) => `/shops/${r.shop_id}?tab=ledger`}
        empty={<EmptyState title={t("empty")} />}
        mobile={(r) => ({
          title: r.shop_name,
          subtitle: t("oldest", { days: n(r.oldest_days) }),
          right: <Money paisa={n(r.outstanding_paisa)} />,
          rightSub: r.shop_phone ? <CallLink phone={r.shop_phone} label={t("call", { name: r.shop_name })} /> : undefined,
        })}
        columns={[
          {
            // Name over number in one cell. As its own column the phone cost
            // the width that pushed Outstanding -- the figure the screen is
            // for -- off the right edge.
            key: "shop",
            header: tc("shop"),
            sort: (r) => r.shop_name,
            cell: (r) => r.shop_name,
            below: (r) => r.shop_phone && <span className="flex pb-1.5"><CallLink phone={r.shop_phone} label={t("call", { name: r.shop_name })} /></span>,
          },
          { key: "nd", header: t("notDue"), align: "right", sort: (r) => n(r.not_due_paisa), cell: (r) => <Money paisa={n(r.not_due_paisa)} /> },
          { key: "a", header: t("d1_30"), align: "right", sort: (r) => n(r.d1_30_paisa), cell: (r) => <Money paisa={n(r.d1_30_paisa)} /> },
          { key: "b", header: t("d31_60"), align: "right", sort: (r) => n(r.d31_60_paisa), cell: (r) => <Money paisa={n(r.d31_60_paisa)} /> },
          { key: "c", header: t("d61_90"), align: "right", sort: (r) => n(r.d61_90_paisa), cell: (r) => <Money paisa={n(r.d61_90_paisa)} /> },
          {
            key: "d",
            header: t("over_90"),
            align: "right",
            sort: (r) => n(r.over_90_paisa),
            cell: (r) => <Money paisa={n(r.over_90_paisa)} className={n(r.over_90_paisa) > 0 ? "text-danger-text" : undefined} />,
          },
          { key: "t", header: t("outstanding"), align: "right", sort: (r) => n(r.outstanding_paisa), cell: (r) => <Money paisa={n(r.outstanding_paisa)} className="font-semibold" /> },
        ]}
      />
    </div>
  );
}

function CallLink({ phone, label }: { phone: string; label: string }) {
  return (
    <Link
      href={`tel:${phone.replace(/[^\d+]/g, "")}`}
      aria-label={label}
      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline print:no-underline"
    >
      <Phone className="size-3 shrink-0" aria-hidden />
      <span className="money">{phone}</span>
    </Link>
  );
}
