"use client";

import { useTranslations } from "next-intl";
import { Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { lineTotal, tryTaka, toTakaInput } from "@/lib/money";
import type { Bucket, PickedProduct } from "@/hooks/use-catalogue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Money } from "./money";
import { MoneyInput } from "./money-input";
import { ProductSearch } from "./product-search";

export type EditorLine = {
  key: string;
  product: PickedProduct;
  qty: number;
  cost: string; // taka text when `withCost`
  condition: "good" | "damaged";
};

type PriceField = "wholesale_price_paisa" | "retail_price_paisa" | "purchase_price_paisa";

export function lineCostPaisa(line: EditorLine): number | null {
  return tryTaka(line.cost);
}

/** What the lines come to, and how many units they hold. */
export function linesSum(lines: EditorLine[], unit: "cost" | PriceField) {
  return {
    units: lines.reduce((a, l) => a + l.qty, 0),
    total: lines.reduce((a, l) => a + lineTotal(unit === "cost" ? (tryTaka(l.cost) ?? 0) : l.product[unit], l.qty), 0),
  };
}

/** How many of this line's product are left for it, after the other lines of the same product. */
function roomFor(line: EditorLine, lines: EditorLine[]): number {
  const others = lines.reduce((a, l) => a + (l !== line && l.product.id === line.product.id ? l.qty : 0), 0);
  return Math.max(0, (line.product.stock ?? 0) - others);
}

const overStock = (lines: EditorLine[]) => lines.filter((l) => l.product.stock !== null && l.qty > roomFor(l, lines));

/** Product lines with quantity, and as asked: the stock left, a unit cost, a condition. */
export function ItemsEditor({
  lines,
  onChange,
  owners,
  stockShopId,
  bucket,
  limitToStock,
  withCost,
  costField = "purchase_price_paisa",
  priceField = "wholesale_price_paisa",
  withCondition,
  addLabel,
}: {
  lines: EditorLine[];
  onChange: (lines: EditorLine[]) => void;
  owners: string[];
  stockShopId?: string;
  bucket?: Bucket;
  limitToStock?: boolean;
  withCost?: boolean;
  costField?: "purchase_price_paisa" | "wholesale_price_paisa";
  priceField?: PriceField;
  withCondition?: boolean;
  addLabel?: string;
}) {
  const t = useTranslations("common");
  const add = (p: PickedProduct) => {
    const existing = lines.find((l) => l.product.id === p.id && l.condition === "good");
    if (existing) {
      onChange(lines.map((l) => (l === existing ? { ...l, qty: l.qty + 1 } : l)));
      return;
    }
    onChange([...lines, { key: `${p.id}-${Date.now()}`, product: p, qty: 1, cost: toTakaInput(p[costField]), condition: "good" }]);
  };
  const update = (key: string, patch: Partial<EditorLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => onChange(lines.filter((l) => l.key !== key));
  const over = limitToStock ? overStock(lines) : [];

  // One grid for the heading and the lines, so the columns meet.
  const grid = cn(
    "md:grid md:items-center md:gap-3 md:px-3",
    withCondition
      ? "md:grid-cols-[minmax(0,1fr)_64px_128px_88px_88px_40px]"
      : withCost
        ? "md:grid-cols-[minmax(0,1fr)_96px_120px_104px_40px]"
        : limitToStock
          ? "md:grid-cols-[minmax(0,1fr)_72px_96px_88px_96px_40px]"
          : "md:grid-cols-[minmax(0,1fr)_96px_88px_96px_40px]",
  );

  return (
    <div className="flex flex-col gap-5">
      <ProductSearch
        owners={owners}
        stockShopId={stockShopId}
        bucket={bucket}
        onlyInStock={limitToStock}
        priceField={withCost ? costField : priceField}
        onPick={add}
        label={addLabel}
        required={lines.length === 0}
      />
      {lines.length > 0 && (
        <div>
          <div className={cn("hidden rounded-lg bg-surface py-3 font-display text-sm leading-[18px] font-medium text-muted-foreground", grid)} aria-hidden>
            <span>{t("product")}</span>
            {limitToStock && <span className="text-right">{t("available")}</span>}
            {withCondition && <span>{t("conditionLabel")}</span>}
            <span>{t("quantity")}</span>
            {!withCondition && <span className={withCost ? undefined : "text-right"}>{withCost ? t("costEach") : t("priceEach")}</span>}
            <span className="text-right">{t("total")}</span>
            <span />
          </div>
          <ul className="divide-y" aria-label={t("products")}>
            {lines.map((l) => {
              const cost = tryTaka(l.cost);
              const unit = withCost ? (cost ?? 0) : l.product[priceField];
              const tooMany = over.includes(l);
              const room = tooMany ? roomFor(l, lines) : 0;
              return (
                <li key={l.key} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 py-3", grid)}>
                  <div className="flex min-w-0 flex-1 basis-[calc(100%-3.5rem)] flex-col md:basis-auto">
                    <span className="font-display text-sm font-medium wrap-break-word">{l.product.name}</span>
                    <span className="text-sm text-muted-foreground">{l.product.barcode ?? "—"}{l.product.unit ? ` · ${l.product.unit}` : ""}</span>
                  </div>
                  {limitToStock && (
                    <span className={cn("money order-3 w-full text-sm font-medium md:order-none md:w-auto md:text-right", tooMany && "text-danger-text")}>
                      <span className="font-normal text-muted-foreground md:hidden">{t("available")} </span>{l.product.stock}
                    </span>
                  )}
                  {withCondition && (
                    <NativeSelect value={l.condition} onChange={(e) => update(l.key, { condition: e.target.value as EditorLine["condition"] })} className="order-4 w-32 md:order-none md:w-full" aria-label={t("conditionLabel")}>
                      <NativeSelectOption value="good">{t("condition.good")}</NativeSelectOption>
                      <NativeSelectOption value="damaged">{t("condition.damaged")}</NativeSelectOption>
                    </NativeSelect>
                  )}
                  <Input
                    inputMode="numeric"
                    value={l.qty || ""}
                    required
                    aria-label={t("quantity")}
                    aria-invalid={tooMany || l.qty <= 0 || undefined}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => update(l.key, { qty: Number(e.target.value.replace(/\D/g, "").slice(0, 6)) })}
                    className="money order-4 w-24 font-medium md:order-none md:w-full"
                  />
                  {withCost ? (
                    <MoneyInput value={l.cost} required onChange={(e) => update(l.key, { cost: e.target.value })} className="order-4 w-32 md:order-none md:w-full" aria-label={t("costEach")} aria-invalid={cost === null || cost < 0 || undefined} />
                  ) : !withCondition && (
                    <span className="order-4 text-sm md:order-none md:text-right"><span className="text-muted-foreground md:hidden">× </span><Money paisa={unit} /></span>
                  )}
                  <Money paisa={lineTotal(unit, l.qty)} className="order-5 ml-auto text-right text-sm md:order-none md:ml-0" />
                  <Button type="button" variant="ghost" size="icon" className="order-2 md:order-none" onClick={() => remove(l.key)} aria-label={t("removeItem", { name: l.product.name })}><Trash2 /></Button>
                  {tooMany && (
                    <p role="alert" className="order-6 flex w-full flex-wrap items-center gap-x-2 text-sm text-danger-text md:order-none md:col-span-full md:-mt-1">
                      {t("onlyAvailable", { count: room })}
                      {room > 0 && (
                        <button type="button" className="min-h-8 font-display font-medium text-foreground underline underline-offset-4" onClick={() => update(l.key, { qty: room })}>
                          {t("useAvailable", { count: room })}
                        </button>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Whether any line asks for more than is in stock. */
export function linesOverStock(lines: EditorLine[]) {
  return overStock(lines).length > 0;
}

export function linesValid(lines: EditorLine[], opts: { withCost?: boolean; limitToStock?: boolean } = {}) {
  if (!lines.length || (opts.limitToStock && linesOverStock(lines))) return false;
  return lines.every((l) => l.qty > 0 && (!opts.withCost || (tryTaka(l.cost) ?? -1) >= 0));
}
