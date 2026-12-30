"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "@/components/icons";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Category, Product } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  CommandDialog, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Money } from "./money";
import { ChoiceChip, ChoiceChips } from "./tabs";

const ALL = "all";
const OTHER = "other";

export type PickedProduct = Product & { stock: number | null };

/**
 * Search products by name or barcode. `owners` limits which catalogues are shown
 * (depot id and/or the shop's own id); `stockShopId` shows the stock held there.
 */
export function ProductPicker({
  owners,
  stockShopId,
  bucket = "saleable",
  onlyInStock = false,
  priceField = "wholesale_price_paisa",
  onPick,
  label,
  open: controlledOpen,
  onOpenChange,
  hideTrigger,
}: {
  owners: string[];
  stockShopId?: string;
  bucket?: "saleable" | "returned" | "damaged";
  onlyInStock?: boolean;
  priceField?: "wholesale_price_paisa" | "retail_price_paisa" | "purchase_price_paisa";
  onPick: (product: PickedProduct) => void;
  label?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const t = useTranslations("common");
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [products, setProducts] = useState<PickedProduct[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [picked, setPicked] = useState(ALL);
  const ownersKey = owners.join(",");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const supabase = supabaseBrowser();
      const [{ data: rows }, { data: named }] = await Promise.all([
        supabase.from("products").select("*").in("owner_shop_id", ownersKey.split(",")).eq("is_active", true).order("name"),
        supabase.from("categories").select("id, name, is_active").order("created_at"),
      ]);
      const stock = new Map<string, number>();
      if (stockShopId) {
        const { data: balances } = await supabase
          .from("stock_balances")
          .select("product_id, saleable_qty, returned_qty, damaged_qty")
          .eq("shop_id", stockShopId);
        for (const b of balances ?? []) stock.set(b.product_id, b[`${bucket}_qty`] as number);
      }
      if (!cancelled) {
        setCategories((named ?? []) as Category[]);
        setProducts(((rows ?? []) as Product[]).map((p) => ({ ...p, stock: stockShopId ? (stock.get(p.id) ?? 0) : null })));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, ownersKey, stockShopId, bucket]);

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
    <>
      {!hideTrigger && (
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <Plus /> {label ?? t("add")}
        </Button>
      )}
      <CommandDialog open={open} onOpenChange={setOpen} title={label ?? t("product")} description={t("searchPlaceholder")}>
        <Command>
          <CommandInput placeholder={t("searchPlaceholder")} />
          {chips.length > 0 && (
            <div className="no-scrollbar shrink-0 overflow-x-auto border-b px-2 py-2 md:overflow-visible">
              <ChoiceChips type="single" value={category} onValueChange={(v) => setPicked(v || ALL)} aria-label={t("category")} className="w-max flex-nowrap gap-1.5 md:w-full md:flex-wrap">
                {chips.map((c) => <ChoiceChip key={c.value} value={c.value} className="shrink-0 px-3">{c.label}</ChoiceChip>)}
              </ChoiceChips>
            </div>
          )}
          <CommandList className="max-h-[60vh]">
            <CommandEmpty>{products === null ? t("loading") : t("noResults")}</CommandEmpty>
            <CommandGroup>
              {visible.map((p) => (
                <CommandItem
                  key={p.id}
                  value={`${p.name} ${p.barcode ?? ""}`}
                  onSelect={() => {
                    onPick(p);
                    setOpen(false);
                  }}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium wrap-break-word">{p.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{p.barcode ?? "—"}</span>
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
    </>
  );
}
