"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { formatBDT, lineTotal } from "@/lib/money";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Section } from "@/components/app/card-section";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";
import type { ReturnItem } from "./page";

const GRID = "md:grid md:grid-cols-[minmax(0,1fr)_56px_96px_96px_104px] md:items-center md:gap-3 md:px-3";

/**
 * DP4/SD3: the depot counts a return into good, damaged and not accepted. The shop was
 * credited for all of it when it sent the goods (R2), so what it owed then is the
 * starting point here, and what is not accepted goes back on its debt.
 */
export function InspectForm({ returnId, items, credited, owes }: { returnId: string; items: ReturnItem[]; credited: number; owes: number }) {
  const t = useTranslations("returns");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [good, setGood] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, String(i.condition === "good" ? i.qty : 0)])));
  const [bad, setBad] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, String(i.condition === "good" ? 0 : i.qty)])));
  const [creditDamaged, setCreditDamaged] = useState(true);
  const [busy, setBusy] = useState(false);

  const g = (i: ReturnItem) => Number(good[i.id] || 0);
  const d = (i: ReturnItem) => Number(bad[i.id] || 0);
  const rest = (i: ReturnItem) => i.qty - g(i) - d(i);
  const sum = (f: (i: ReturnItem) => number) => items.reduce((a, i) => a + f(i), 0);
  const ready = items.every((i) => good[i.id] !== "" && bad[i.id] !== "" && rest(i) >= 0);
  const credit = sum((i) => (i.credit_billing_mode === "on_arrival" ? lineTotal(i.unit_credit_paisa, Math.max(0, g(i) + (creditDamaged ? d(i) : 0))) : 0));
  const before = owes + credited;
  const billed = items.some((i) => i.credit_billing_mode === "on_arrival");

  const box = (i: ReturnItem, values: Record<string, string>, set: typeof setGood, label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground md:sr-only">{label}</span>
      <Input
        inputMode="numeric" required value={values[i.id]} aria-label={`${label}, ${i.products?.name ?? ""}`}
        aria-invalid={rest(i) < 0 || undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => set((s) => ({ ...s, [i.id]: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
        className="money w-20 font-medium md:w-full"
      />
    </label>
  );

  return (
    <div data-form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Section>
        <p className="mb-4 text-sm text-muted-foreground">{t("inspectBody")}</p>
        <div className={`hidden rounded-lg bg-surface py-3 font-display text-sm font-medium text-muted-foreground ${GRID}`} aria-hidden>
          <span>{tc("product")}</span><span className="text-right">{t("sentCount")}</span><span>{t("good")}</span><span>{t("damaged")}</span><span className="text-right">{t("notAccepted")}</span>
        </div>
        <ul className="divide-y">
          {items.map((i) => (
            <li key={i.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-3 ${GRID}`}>
              <span className="flex w-full min-w-0 flex-col md:w-auto">
                <span className="font-display text-sm font-medium wrap-break-word">{i.products?.name}</span>
                <span className="text-sm text-muted-foreground">{t("shopSays", { condition: tc(`condition.${i.condition}`) })}</span>
                {rest(i) < 0 && <span className="text-sm text-danger-text">{t("moreThanSent", { count: i.qty })}</span>}
              </span>
              <span className="money text-sm font-medium md:text-right"><span className="font-normal text-muted-foreground md:hidden">{t("sentCount")} </span>{i.qty}</span>
              {box(i, good, setGood, t("good"))}
              {box(i, bad, setBad, t("damaged"))}
              <span className="money text-sm font-medium md:text-right"><span className="font-normal text-muted-foreground md:hidden">{t("notAccepted")} </span>{Math.max(0, rest(i))}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t("creditCard")} className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-5">
          <Sums items={[
            { label: t("backToStock"), value: sum(g) },
            { label: t("setAside"), value: sum(d) },
            { label: t("notAccepted"), value: sum((i) => Math.max(0, rest(i))) },
          ]} />
          {billed && sum(d) > 0 && (
            <Field>
              <FieldLabel htmlFor="damaged-credit">{t("damagedCredit")}</FieldLabel>
              <NativeSelect id="damaged-credit" value={creditDamaged ? "full" : "none"} onChange={(e) => setCreditDamaged(e.target.value === "full")}>
                <NativeSelectOption value="full">{t("creditFull")}</NativeSelectOption>
                <NativeSelectOption value="none">{t("creditNone")}</NativeSelectOption>
              </NativeSelect>
            </Field>
          )}
          {billed ? (
            <Sums items={[
              { label: t("credit"), value: formatBDT(credit), strong: true },
              { label: t("owedBefore"), value: formatBDT(before) },
              { label: t("owesAfter"), value: formatBDT(before - credit), strong: true },
            ]} />
          ) : <p className="text-sm text-muted-foreground">{t("afterSaleNoCredit")}</p>}
          {sum((i) => Math.max(0, rest(i))) > 0 && <p className="text-sm text-muted-foreground">{t("goesBack")}</p>}
          <SaveButton size="lg" ready={ready} disabled={busy} onClick={async () => {
            setBusy(true);
            await run("inspect_return", {
              p_return_id: returnId,
              p_items: items.map((i) => ({ item_id: i.id, restock_qty: g(i), damaged_qty: d(i), rejected_qty: rest(i) })),
              p_damaged_credit: creditDamaged,
            }, { success: t("inspected") });
            setBusy(false);
          }}>{busy ? tc("saving") : billed ? t("confirmCredit", { amount: formatBDT(credit) }) : t("inspect")}</SaveButton>
        </div>
      </Section>
    </div>
  );
}
