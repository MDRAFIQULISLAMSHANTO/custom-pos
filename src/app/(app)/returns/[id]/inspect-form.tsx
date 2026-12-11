"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/app/card-section";
import { QtyStepper } from "@/components/app/qty-stepper";
import type { ReturnItem } from "./page";

/** DP4/SD3: depot splits returned goods into restock and damaged. */
export function InspectForm({ returnId, items }: { returnId: string; items: ReturnItem[] }) {
  const t = useTranslations("returns");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [restock, setRestock] = useState<Record<string, number>>(() =>
    Object.fromEntries(items.map((i) => [i.id, i.condition === "good" ? i.qty : 0])),
  );
  const [busy, setBusy] = useState(false);
  return (
    <Section title={t("inspectTitle")}>
      <p className="mb-4 text-sm text-muted-foreground">{t("inspectBody")}</p>
      <ul className="divide-y overflow-hidden rounded-xl border">
        {items.map((i) => {
          const r = restock[i.id] ?? 0;
          return (
            <li key={i.id} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-col">
                <span className="text-sm font-medium">{i.products?.name} × {i.qty}</span>
                <span className="text-xs text-muted-foreground">{t("reported")} {tc(`condition.${i.condition}`)}</span>
              </div>
              <div className="flex items-center gap-4 text-sm">
                <span className="flex items-center gap-2">{t("restock")} <QtyStepper value={r} min={0} max={i.qty} onChange={(v) => setRestock((s) => ({ ...s, [i.id]: v }))} /></span>
                <span className="text-danger-text">{t("damaged")} {i.qty - r}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button size="lg" disabled={busy} onClick={async () => {
          setBusy(true);
          await run("inspect_return", {
            p_return_id: returnId,
            p_items: items.map((i) => ({ item_id: i.id, restock_qty: restock[i.id] ?? 0, damaged_qty: i.qty - (restock[i.id] ?? 0) })),
          }, { success: t("inspected") });
          setBusy(false);
        }}>{busy ? tc("saving") : t("inspect")}</Button>
      </div>
    </Section>
  );
}
