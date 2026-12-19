"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBDT } from "@/lib/money";
import type { Category } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { ChoiceChip, ChoiceChips } from "@/components/app/tabs";
import type { RegisterProduct } from "./register";

const ALL = "all";
/** Products that were never given a category still have to be reachable. */
const OTHER = "other";

/**
 * A scanner is the fast path, but plenty of goods on a depot shelf carry no
 * barcode, and reaching them through a dialog costs three taps every time.
 * These tiles are the shelf: in stock, in name order, one tap to the cart.
 * The chips over them pick one category, so a long shelf is two taps, not a scroll.
 */
export function QuickPicks({
  products,
  categories,
  priceType,
  inCart,
  onPick,
  disabled,
}: {
  products: RegisterProduct[];
  categories: Category[];
  priceType: "retail" | "wholesale";
  inCart: (productId: string) => number;
  onPick: (p: RegisterProduct) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("sell");
  const tc = useTranslations("common");
  const [q, setQ] = useState("");

  const [picked, setPicked] = useState(ALL);

  // Only categories with something to sell: an empty shelf is not worth a chip.
  const chips = useMemo(() => {
    const held = new Set(products.filter((p) => p.stock > 0).map((p) => p.categoryId ?? OTHER));
    const named = categories.filter((c) => held.has(c.id)).map((c) => ({ value: c.id, label: c.name }));
    return named.length === 0 ? [] : [
      { value: ALL, label: tc("all") },
      ...named,
      ...(held.has(OTHER) ? [{ value: OTHER, label: t("otherCategory") }] : []),
    ];
  }, [products, categories, t, tc]);
  // The last piece of a category was sold: show everything rather than an empty shelf.
  const category = chips.some((c) => c.value === picked) ? picked : ALL;

  const shelf = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return products
      .filter((p) => category === ALL || (p.categoryId ?? OTHER) === category)
      .filter((p) => p.stock > 0 && (!needle || p.name.toLowerCase().includes(needle) || p.barcode?.includes(needle)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, q, category]);

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-background md:flex-1">
      <header className="flex items-center gap-3 border-b px-3 py-2.5">
        <h2 className="text-card-title shrink-0">{t("quickAdd")}</h2>
        <div className="relative ml-auto min-w-0 flex-1 md:max-w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("filterShelf")}
            aria-label={t("filterShelf")}
            className="h-9 pl-8"
          />
        </div>
      </header>
      {chips.length > 0 && (
        <div className="no-scrollbar shrink-0 overflow-x-auto border-b px-3 py-2 md:overflow-visible">
          <ChoiceChips
            type="single"
            value={category}
            onValueChange={(v) => setPicked(v || ALL)}
            aria-label={t("categories")}
            className="w-max flex-nowrap gap-1.5 md:w-full md:flex-wrap"
          >
            {chips.map((c) => <ChoiceChip key={c.value} value={c.value} className="shrink-0 px-3">{c.label}</ChoiceChip>)}
          </ChoiceChips>
        </div>
      )}
      {shelf.length === 0 ? (
        <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("shelfEmpty")}</p>
      ) : (
        <ul className="grid grid-cols-2 content-start gap-2 p-2 sm:grid-cols-3 md:min-h-0 md:flex-1 md:overflow-y-auto xl:grid-cols-4">
          {shelf.map((p) => {
            const price = priceType === "wholesale" ? p.wholesale : p.retail;
            const taken = inCart(p.id);
            const left = p.stock - taken;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={disabled || left <= 0}
                  onClick={() => onPick(p)}
                  className={cn(
                    "flex h-full min-h-20 md:min-h-24 w-full flex-col items-start justify-between gap-1 rounded-lg border p-2.5 text-left transition-colors duration-150",
                    "hover:border-input hover:bg-surface disabled:opacity-40",
                    taken > 0 && "border-primary/40 bg-primary-soft",
                  )}
                >
                  <span className="line-clamp-2 text-xs leading-4 font-medium">{p.name}</span>
                  <span className="flex w-full items-baseline justify-between gap-1">
                    <span className="money text-sm font-semibold">{formatBDT(price)}</span>
                    <span className={cn("money text-[11px]", left <= 3 ? "text-warning-text" : "text-subtle-foreground")}>
                      {left}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
