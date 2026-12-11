"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { lineTotal } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/app/card-section";
import { Money } from "@/components/app/money";
import { QtyStepper } from "@/components/app/qty-stepper";
import type { InvoiceItem } from "./page";

/** SD2: the shop counts what arrived; anything missing becomes a shortage (R1: due only for what's received). */
export function ConfirmReceipt({ invoiceId, items }: { invoiceId: string; items: InvoiceItem[] }) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [received, setReceived] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [i.id, i.qty])));
  const [busy, setBusy] = useState(false);
  const total = items.reduce((sum, i) => sum + lineTotal(i.unit_price_paisa, received[i.id] ?? 0), 0);

  return (
    <Section title={t("confirmTitle")}>
      <p className="mb-4 text-sm text-muted-foreground">{t("confirmBody")}</p>
      <ul className="divide-y overflow-hidden rounded-xl border">
        {items.map((i) => {
          const r = received[i.id] ?? 0;
          return (
            <li key={i.id} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-col">
                <span className="text-sm font-medium">{i.products?.name}</span>
                <span className="text-xs text-muted-foreground">
                  {t("ordered")} {i.qty} · <Money paisa={i.unit_price_paisa} />
                  {r < i.qty && <span className="text-warning-text"> · {t("shortageQty", { count: i.qty - r })}</span>}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <QtyStepper value={r} min={0} max={i.qty} onChange={(v) => setReceived((s) => ({ ...s, [i.id]: v }))} label={t("received")} />
                <Money paisa={lineTotal(i.unit_price_paisa, r)} className="w-28 text-right text-sm font-semibold" />
              </div>
            </li>
          );
        })}
        <li className="flex justify-between bg-surface px-3 py-2.5 text-sm font-semibold"><span>{t("receivedTotal")}</span><Money paisa={total} /></li>
      </ul>
      <div className="mt-4 flex justify-end">
        <Button
          size="lg"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await run("confirm_invoice_receipt", {
              p_invoice_id: invoiceId,
              p_items: items.map((i) => ({ item_id: i.id, received_qty: received[i.id] ?? 0 })),
            }, { success: t("confirmed") });
            setBusy(false);
          }}
        >
          {busy ? tc("saving") : t("confirm")}
        </Button>
      </div>
    </Section>
  );
}
