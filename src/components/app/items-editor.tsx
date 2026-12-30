"use client";

import { useTranslations } from "next-intl";
import { Trash2 } from "@/components/icons";
import { lineTotal, tryTaka, toTakaInput } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Money } from "./money";
import { MoneyInput } from "./money-input";
import { ProductPicker, type PickedProduct } from "./product-picker";
import { QtyStepper } from "./qty-stepper";

export type EditorLine = {
  key: string;
  product: PickedProduct;
  qty: number;
  cost: string; // taka text when `withCost`
  condition: "good" | "damaged";
};

export function lineCostPaisa(line: EditorLine): number | null {
  return tryTaka(line.cost);
}

/** Product lines with quantity, optional unit cost and condition. */
export function ItemsEditor({
  lines,
  onChange,
  owners,
  stockShopId,
  bucket,
  limitToStock,
  withCost,
  costField = "purchase_price_paisa",
  priceField,
  withCondition,
  addLabel,
}: {
  lines: EditorLine[];
  onChange: (lines: EditorLine[]) => void;
  owners: string[];
  stockShopId?: string;
  bucket?: "saleable" | "returned" | "damaged";
  limitToStock?: boolean;
  withCost?: boolean;
  costField?: "purchase_price_paisa" | "wholesale_price_paisa";
  priceField?: "wholesale_price_paisa" | "retail_price_paisa" | "purchase_price_paisa";
  withCondition?: boolean;
  addLabel?: string;
}) {
  const t = useTranslations("common");
  const add = (p: PickedProduct) => {
    const existing = lines.find((l) => l.product.id === p.id && l.condition === "good");
    if (existing && !withCondition) {
      onChange(lines.map((l) => (l === existing ? { ...l, qty: l.qty + 1 } : l)));
      return;
    }
    onChange([...lines, { key: `${p.id}-${Date.now()}`, product: p, qty: 1, cost: toTakaInput(p[costField]), condition: "good" }]);
  };
  const update = (key: string, patch: Partial<EditorLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => onChange(lines.filter((l) => l.key !== key));
  const priced = priceField ?? (withCost ? undefined : "wholesale_price_paisa");
  const total = lines.reduce((sum, l) => {
    const unit = withCost ? (tryTaka(l.cost) ?? 0) : priced ? l.product[priced] : 0;
    return sum + lineTotal(unit, l.qty);
  }, 0);

  return (
    <div className="flex flex-col gap-3">
      {lines.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-xl border">
          {lines.map((l) => {
            const max = limitToStock && l.product.stock !== null ? l.product.stock : undefined;
            const over = max !== undefined && l.qty > max;
            const cost = tryTaka(l.cost);
            const unit = withCost ? (cost ?? 0) : priced ? l.product[priced] : 0;
            return (
              <li key={l.key} className="flex flex-col gap-3 p-3 md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium wrap-break-word">{l.product.name}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{l.product.barcode ?? "—"}</span>
                    {l.product.stock !== null && <> · <span className={over ? "text-danger-text" : ""}>{t("pieces", { count: l.product.stock })}</span></>}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {withCondition && (
                    <NativeSelect value={l.condition} onChange={(e) => update(l.key, { condition: e.target.value as EditorLine["condition"] })} className="w-32" aria-label={t("status")}>
                      <NativeSelectOption value="good">{t("condition.good")}</NativeSelectOption>
                      <NativeSelectOption value="damaged">{t("condition.damaged")}</NativeSelectOption>
                    </NativeSelect>
                  )}
                  <QtyStepper value={l.qty} onChange={(qty) => update(l.key, { qty })} />
                  {withCost && (
                    <MoneyInput value={l.cost} onChange={(e) => update(l.key, { cost: e.target.value })} className="w-32" aria-label={t("cost")} aria-invalid={cost === null} />
                  )}
                  {(withCost || priced) && <Money paisa={lineTotal(unit, l.qty)} className="w-28 text-right text-sm font-semibold" />}
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(l.key)} aria-label={t("remove")}><Trash2 /></Button>
                </div>
              </li>
            );
          })}
          {(withCost || priced) && (
            <li className="flex items-center justify-between bg-surface px-3 py-2.5 text-sm font-semibold">
              <span>{t("total")}</span>
              <Money paisa={total} />
            </li>
          )}
        </ul>
      )}
      <div>
        <ProductPicker
          owners={owners}
          stockShopId={stockShopId}
          bucket={bucket}
          onlyInStock={limitToStock}
          priceField={withCost ? costField : (priced ?? "wholesale_price_paisa")}
          onPick={add}
          label={addLabel}
        />
      </div>
    </div>
  );
}

export function linesValid(lines: EditorLine[], opts: { withCost?: boolean; limitToStock?: boolean } = {}) {
  if (!lines.length) return false;
  const perProduct = new Map<string, number>();
  for (const l of lines) perProduct.set(l.product.id, (perProduct.get(l.product.id) ?? 0) + l.qty);
  return lines.every((l) => {
    if (l.qty <= 0) return false;
    if (opts.withCost && (tryTaka(l.cost) === null || (tryTaka(l.cost) ?? -1) < 0)) return false;
    if (opts.limitToStock && l.product.stock !== null && (perProduct.get(l.product.id) ?? 0) > l.product.stock) return false;
    return true;
  });
}
