"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useCatalogue, type Bucket, type PickedProduct } from "@/hooks/use-catalogue";
import {
  CommandDialog, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Money } from "./money";
import { ChoiceChip, ChoiceChips } from "./tabs";

const ALL = "all";
const OTHER = "other";

export type { PickedProduct };

/**
 * The counter's product window: search by name or barcode, or tap a category. `owners` limits
 * which catalogues are shown (depot id and/or the shop's own id); `stockShopId` shows the stock
 * held there. Forms use the `ProductSearch` line instead.
 */
export function ProductPicker({
  owners,
  stockShopId,
  bucket,
  onlyInStock = false,
  priceField = "wholesale_price_paisa",
  onPick,
  label,
  open,
  onOpenChange,
}: {
  owners: string[];
  stockShopId?: string;
  bucket?: Bucket;
  onlyInStock?: boolean;
  priceField?: "wholesale_price_paisa" | "retail_price_paisa" | "purchase_price_paisa";
  onPick: (product: PickedProduct) => void;
  label?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("common");
  const { products, categories } = useCatalogue({ enabled: open, owners, stockShopId, bucket });
  const [picked, setPicked] = useState(ALL);

  const offered = useMemo(
    () => (products ?? []).filter((p) => !onlyInStock || (p.stock ?? 0) > 0),
    [products, onlyInStock],
  );
  // Only categories that have something to pick here.
  const chips = useMemo(() => {
    const held = new Set(offered.map((p) => p.category_id ?? OTHER));
    const named = categories.filter((c) => held.has(c.id)).map((c) => ({ value: c.id, label: c.name }));
    return named.length === 0 ? [] : [{ value: ALL, label: t("all") }, ...named, ...(held.has(OTHER) ? [{ value: OTHER, label: t("noCategory") }] : [])];
  }, [offered, categories, t]);
  const category = chips.some((c) => c.value === picked) ? picked : ALL;
  const visible = category === ALL ? offered : offered.filter((p) => (p.category_id ?? OTHER) === category);

  return (
    // Never taller than the screen: the categories stay one row and only the list scrolls.
    <CommandDialog open={open} onOpenChange={onOpenChange} title={label ?? t("product")} description={t("searchPlaceholder")}
      className="top-[6dvh] flex h-[min(640px,88dvh)] flex-col">
      <Command className="min-h-0 flex-1">
        <CommandInput placeholder={t("productSearch")} />
        {chips.length > 0 && (
          <div className="shrink-0 overflow-x-auto border-b px-2 py-2">
            <ChoiceChips type="single" value={category} onValueChange={(v) => setPicked(v || ALL)} aria-label={t("category")} className="w-max flex-nowrap gap-1.5">
              {chips.map((c) => <ChoiceChip key={c.value} value={c.value} className="shrink-0 px-3">{c.label}</ChoiceChip>)}
            </ChoiceChips>
          </div>
        )}
        <CommandList className="max-h-none min-h-0 flex-1">
          <CommandEmpty>{products === null ? t("loading") : t("noResults")}</CommandEmpty>
          <CommandGroup>
            {visible.map((p) => (
              <CommandItem
                key={p.id}
                value={`${p.name} ${p.barcode ?? ""}`}
                onSelect={() => {
                  onPick(p);
                  onOpenChange(false);
                }}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium wrap-break-word">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.barcode ?? "—"}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end text-xs">
                  <Money paisa={p[priceField]} className="text-sm" />
                  {p.stock !== null && (
                    <span className={p.stock > 0 ? "text-muted-foreground" : "text-danger-text"}>
                      {t("pieces", { count: p.stock })}
                    </span>
                  )}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
