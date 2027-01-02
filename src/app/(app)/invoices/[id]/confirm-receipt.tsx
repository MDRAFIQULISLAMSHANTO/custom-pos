"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { formatBDT, lineTotal } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/app/card-section";
import { Money } from "@/components/app/money";
import { Notice } from "@/components/app/notice";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";
import type { InvoiceItem } from "./page";

const GRID = "md:grid md:grid-cols-[minmax(0,1fr)_64px_96px_112px_96px] md:items-center md:gap-3 md:px-3";

/** SD2: the shop counts what arrived; anything missing becomes a shortage (R1: due only for what's received). */
export function ConfirmReceipt({ invoiceId, items, owes, billed }: {
  invoiceId: string;
  items: InvoiceItem[];
  owes: number;
  /** Whether what arrives is added to the shop's debt (D2). */
  billed: boolean;
}) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, String(i.qty)])));
  const [busy, setBusy] = useState(false);
  const arrived = (i: InvoiceItem) => Number(typed[i.id] || 0);
  const units = items.reduce((a, i) => a + arrived(i), 0);
  const missing = items.reduce((a, i) => a + Math.max(0, i.qty - arrived(i)), 0);
  const total = items.reduce((a, i) => a + lineTotal(i.unit_price_paisa, arrived(i)), 0);
  const ready = items.every((i) => typed[i.id] !== "" && arrived(i) <= i.qty);

  const save = async () => {
    setBusy(true);
    await run("confirm_invoice_receipt", {
      p_invoice_id: invoiceId,
      p_items: items.map((i) => ({ item_id: i.id, received_qty: arrived(i) })),
    }, { success: t("confirmed") });
    setBusy(false);
  };

  return (
    <div data-form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Section title={t("confirmTitle")} actions={
        <Button variant="outline" size="sm" onClick={() => setTyped(Object.fromEntries(items.map((i) => [i.id, "0"])))}>{t("nothingArrived")}</Button>
      }>
        <p className="mb-4 text-sm text-muted-foreground">{t("confirmBody")}</p>
        <div className={`hidden rounded-lg bg-surface py-3 font-display text-sm font-medium text-muted-foreground ${GRID}`} aria-hidden>
          <span>{tc("product")}</span><span className="text-right">{t("ordered")}</span><span>{t("arrived")}</span><span>{t("ifShort")}</span><span className="text-right">{tc("total")}</span>
        </div>
        <ul className="divide-y">
          {items.map((i) => {
            const r = arrived(i);
            return (
              <li key={i.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 py-3 ${GRID}`}>
                <span className="flex w-full min-w-0 flex-col md:w-auto">
                  <span className="font-display text-sm font-medium wrap-break-word">{i.products?.name}</span>
                  <span className="text-sm text-muted-foreground"><Money paisa={i.unit_price_paisa} className="font-normal text-muted-foreground" /></span>
                </span>
                <span className="money text-sm font-medium md:text-right"><span className="font-normal text-muted-foreground md:hidden">{t("ordered")} </span>{i.qty}</span>
                <Input
                  inputMode="numeric" required value={typed[i.id]} aria-label={t("received")}
                  aria-invalid={r > i.qty || undefined}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setTyped((s) => ({ ...s, [i.id]: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                  className="money w-24 font-medium md:w-full"
                />
                <span className={`text-sm ${r === i.qty ? "text-muted-foreground" : "text-danger-text"}`}>
                  {r > i.qty ? t("tooMany", { count: i.qty }) : r === i.qty ? t("allArrived") : t("shortageQty", { count: i.qty - r })}
                </span>
                <Money paisa={lineTotal(i.unit_price_paisa, r)} className="ml-auto text-right text-sm md:ml-0" />
              </li>
            );
          })}
        </ul>
      </Section>
      <Section title={t("whatChanges")} className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-5">
          <Sums items={[{ label: t("unitsAdded"), value: units, strong: true }, { label: t("missingUnits"), value: missing }]} />
          <Sums items={billed ? [
            { label: t("owedBefore"), value: formatBDT(owes) },
            { label: t("deliveryAdds"), value: formatBDT(total) },
            { label: t("owedAfter"), value: formatBDT(owes + total), strong: true },
          ] : [{ label: t("receivedTotal"), value: formatBDT(total), strong: true }]} />
          {missing > 0 && <Notice tone="warning">{t("missingNote", { count: missing })}</Notice>}
          <SaveButton size="lg" className="w-full" ready={ready} disabled={busy} onClick={() => void save()}>
            {busy ? tc("saving") : t("confirm", { count: units })}
          </SaveButton>
        </div>
      </Section>
    </div>
  );
}
