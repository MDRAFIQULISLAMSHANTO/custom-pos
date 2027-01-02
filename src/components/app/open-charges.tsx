import { docNote } from "@/lib/doc-no";
import { getTranslations } from "next-intl/server";
import { getDates } from "@/lib/server-dates";
import { Badge } from "@/components/ui/badge";
import { Section } from "./card-section";
import { DataList } from "./data-list";
import { EmptyState } from "./empty-state";
import { Money } from "./money";

export type OpenCharge = {
  id: string;
  entry_at: string;
  due_date: string;
  type: string;
  note: string | null;
  ref_table: string | null;
  ref_id: string | null;
  amount_paisa: number;
  outstanding_paisa: number;
  days_overdue: number;
};

const n = (v: unknown) => Number(v ?? 0);

/**
 * G1/G2: the charges a shop still owes, oldest due first, each showing how much
 * of it payments have already cleared. This is the list the depot works down.
 */
export async function OpenCharges({ rows }: { rows: OpenCharge[] }) {
  const t = await getTranslations("dues");
  const { formatDate } = await getDates();
  const tc = await getTranslations("common");
  const tl = await getTranslations("ledger");
  const label = (r: OpenCharge) => (r.note && docNote(r.note)) || tl(`type.${r.type}` as never);
  const age = (r: OpenCharge) =>
    n(r.days_overdue) > 0 ? (
      <Badge variant={n(r.days_overdue) > 60 ? "danger" : "warning"}>{t("overdueBy", { days: n(r.days_overdue) })}</Badge>
    ) : (
      <span className="text-xs text-muted-foreground">{t("dueOn", { date: formatDate(r.due_date) })}</span>
    );

  return (
    <Section title={t("openCharges")} bodyClassName="p-0">
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        empty={<EmptyState title={t("openChargesEmpty")} />}
        mobile={(r) => ({
          title: label(r),
          // The desktop table has a column for this; on a phone it rides along
          // with the date, or a part-paid charge looks like a whole one.
          subtitle: n(r.outstanding_paisa) < n(r.amount_paisa)
            ? `${formatDate(r.entry_at)} · ${t("partlyPaid")}`
            : formatDate(r.entry_at),
          right: <Money paisa={n(r.outstanding_paisa)} />,
          rightSub: age(r),
        })}
        columns={[
          { key: "date", header: tc("date"), cell: (r) => formatDate(r.entry_at) },
          { key: "details", header: tc("details"), cell: (r) => label(r) },
          { key: "due", header: t("dueOn", { date: "" }).trim(), cell: (r) => age(r) },
          { key: "amount", header: tc("amount"), align: "right", cell: (r) => <Money paisa={n(r.amount_paisa)} /> },
          {
            key: "left",
            header: t("outstanding"),
            align: "right",
            cell: (r) => (
              <span className="flex flex-col items-end">
                <Money paisa={n(r.outstanding_paisa)} className="font-semibold" />
                {n(r.outstanding_paisa) < n(r.amount_paisa) && (
                  <span className="text-xs text-muted-foreground">{t("partlyPaid")}</span>
                )}
              </span>
            ),
          },
        ]}
      />
    </Section>
  );
}
