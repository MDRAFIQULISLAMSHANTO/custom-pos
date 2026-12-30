"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatBDT } from "@/lib/money";
import type { Category } from "@/lib/types";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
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
    <section className="card-surface flex min-h-0 flex-col overflow-hidden md:flex-1">
      <header className="flex flex-col gap-3 px-4 pt-4 md:px-5 md:pt-5">
        <h2 className="text-section-title">{t("quickAdd")}</h2>
        <InputGroup>
          <InputGroupAddon><Search /></InputGroupAddon>
          <InputGroupInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("filterShelf")} aria-label={t("filterShelf")} />
        </InputGroup>
      </header>
      {chips.length > 0 && (
        <div className="no-scrollbar shrink-0 overflow-x-auto px-4 pt-3 md:max-h-40 md:overflow-y-auto md:px-5">
          <ChoiceChips
            type="single"
            value={category}
            onValueChange={(v) => setPicked(v || ALL)}
            aria-label={t("categories")}
            className="w-max flex-nowrap gap-2 md:w-full md:flex-wrap"
          >
            {chips.map((c) => <ChoiceChip key={c.value} value={c.value} className="shrink-0">{c.label}</ChoiceChip>)}
          </ChoiceChips>
        </div>
      )}
      {shelf.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("shelfEmpty")}</p>
      ) : (
        <ul className="mt-3 border-t p-2 md:min-h-0 md:flex-1 md:overflow-y-auto">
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
                    "flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-100",
                    "hover:bg-muted disabled:text-subtle-foreground disabled:hover:bg-transparent",
                    taken > 0 && "bg-primary-soft hover:bg-primary-soft",
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-display text-sm leading-[18px] font-medium wrap-break-word">{p.name}</span>
                    <span className={cn("text-sm leading-[18px] text-muted-foreground", left <= 3 && "text-warning-text")}>{t("inStock", { count: left })}</span>
                  </span>
                  <span className="money shrink-0 font-display text-sm font-medium">{formatBDT(price)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
