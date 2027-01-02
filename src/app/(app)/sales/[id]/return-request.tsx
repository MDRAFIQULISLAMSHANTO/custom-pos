"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Undo2 } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { returnRefund } from "@/lib/money";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Segmented, SegmentedItem } from "@/components/app/tabs";
import { Section } from "@/components/app/card-section";
import { Money } from "@/components/app/money";
import { QtyStepper } from "@/components/app/qty-stepper";
import { SaveButton } from "@/components/app/save-button";
import type { SaleItem } from "./page";

/** D9: staff request a customer return; a shop admin approves it. */
export function ReturnRequest({ saleId, items, returned, hasCustomer }: { saleId: string; items: SaleItem[]; returned: Record<string, { qty: number; paisa: number }>; hasCustomer: boolean }) {
  const t = useTranslations("sales");
  const tc = useTranslations("common");
  const tr = useTranslations("returns.customer");
  const { run } = useRpc();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [cond, setCond] = useState<Record<string, "good" | "damaged">>({});
  const [method, setMethod] = useState<"cash" | "due_reduction">("cash");
  const [busy, setBusy] = useState(false);
  const chosen = items.filter((i) => (qty[i.id] ?? 0) > 0);
  // What the customer paid for the line, after any promo (the server books the same).
  const refund = chosen.reduce((a, i) => a + returnRefund(
    { total: Number(i.line_total_paisa), qty: i.qty }, returned[i.id] ?? { qty: 0, paisa: 0 }, qty[i.id] ?? 0), 0);

  return (
    <Section title={t("returnTitle")}>
      <p className="mb-3 text-sm text-muted-foreground">{t("returnBody")}</p>
      <ul className="mb-4 divide-y overflow-hidden rounded-xl border">
        {items.map((i) => {
          const left = i.qty - (returned[i.id]?.qty ?? 0);
          return (
            <li key={i.id} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-col">
                <span className="text-sm font-medium">{i.product_name} × {i.qty}</span>
                {(returned[i.id]?.qty ?? 0) > 0 && <span className="text-xs text-muted-foreground">{t("alreadyReturned", { count: returned[i.id]?.qty ?? 0 })}</span>}
              </div>
              <div className="flex items-center gap-2">
                <NativeSelect value={cond[i.id] ?? "good"} onChange={(e) => setCond((c) => ({ ...c, [i.id]: e.target.value as "good" | "damaged" }))} className="w-32" aria-label={t("condition")} disabled={left <= 0}>
                  <NativeSelectOption value="good">{tc("condition.good")}</NativeSelectOption>
                  <NativeSelectOption value="damaged">{tc("condition.damaged")}</NativeSelectOption>
                </NativeSelect>
                <QtyStepper value={qty[i.id] ?? 0} min={0} max={Math.max(0, left)} onChange={(v) => setQty((q) => ({ ...q, [i.id]: v }))} label={t("returnQty")} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm">{t("refund")}</span>
          <Segmented type="single" value={method} onValueChange={(v) => v && setMethod(v as typeof method)}>
            <SegmentedItem value="cash">{tr("refundMethod.cash")}</SegmentedItem>
            <SegmentedItem value="due_reduction" disabled={!hasCustomer}>{tr("refundMethod.due_reduction")}</SegmentedItem>
          </Segmented>
        </div>
        <div className="flex items-center gap-3">
          <Money paisa={refund} className="font-semibold" />
          <SaveButton ready={chosen.length > 0} reason={t("pickReturn")} disabled={busy} onClick={async () => {
            setBusy(true);
            const { error } = await run("request_customer_return", {
              p_sale_id: saleId,
              p_items: chosen.map((i) => ({ sale_item_id: i.id, qty: qty[i.id], condition: cond[i.id] ?? "good" })),
              p_refund_method: method,
              p_note: null,
            }, { success: t("requested") });
            setBusy(false);
            if (!error) setQty({});
          }}><Undo2 /> {t("requestReturn")}</SaveButton>
        </div>
      </div>
    </Section>
  );
}
