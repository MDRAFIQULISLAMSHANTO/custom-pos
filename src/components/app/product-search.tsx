"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ScanBarcode } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useCatalogue, type Bucket, type PickedProduct } from "@/hooks/use-catalogue";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Money } from "./money";

const SHOWN = 8;

/**
 * One line to add products: scan a barcode or type a name, with the matches right below it.
 * It keeps the cursor after each pick, so the next scan goes straight in.
 */
export function ProductSearch({ owners, stockShopId, bucket, onlyInStock, priceField = "wholesale_price_paisa", onPick, label, required }: {
  owners: string[];
  stockShopId?: string;
  bucket?: Bucket;
  /** A product without stock is listed, but cannot be added. */
  onlyInStock?: boolean;
  priceField?: "wholesale_price_paisa" | "retail_price_paisa" | "purchase_price_paisa";
  onPick: (product: PickedProduct) => void;
  label?: string;
  /** Nothing is added yet: counts as an empty field when a save is tried. */
  required?: boolean;
}) {
  const t = useTranslations("common");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { products } = useCatalogue({ owners, stockShopId, bucket });
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const term = text.trim().toLowerCase();

  const found = useMemo(() => {
    const all = products ?? [];
    if (!term) return all.filter((p) => !onlyInStock || (p.stock ?? 0) > 0);
    const words = term.split(/\s+/);
    return all
      .filter((p) => p.barcode?.toLowerCase().includes(term) || words.every((w) => p.name.toLowerCase().includes(w)))
      .sort((a, b) => Number(b.barcode === term) - Number(a.barcode === term)
        || Number(b.name.toLowerCase().startsWith(term)) - Number(a.name.toLowerCase().startsWith(term)));
  }, [products, term, onlyInStock]);
  const shown = found.slice(0, SHOWN);
  const blocked = (p: PickedProduct) => Boolean(onlyInStock) && (p.stock ?? 0) <= 0;

  const pick = (p: PickedProduct | undefined) => {
    if (!p || blocked(p)) return;
    onPick(p);
    setText("");
    setAt(0);
    setOpen(false);
    input.current?.focus();
  };

  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <Field missing={t("addOneProduct")}>
        <FieldLabel htmlFor={id}>{label ?? t("addProduct")}</FieldLabel>
        <InputGroup>
          <InputGroupAddon><ScanBarcode className="size-5" /></InputGroupAddon>
          <InputGroupInput
            id={id}
            ref={input}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={open && shown[at] ? `${id}-${at}` : undefined}
            autoComplete="off"
            enterKeyHint="done"
            required={required}
            value={text}
            placeholder={t("productSearch")}
            onClick={() => setOpen(true)}
            onChange={(e) => { setText(e.target.value); setAt(0); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // A scanner ends with Enter; that adds the product, it does not save the form.
                if (open || term) pick(shown[at]);
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (!open) setOpen(true);
                else setAt((n) => Math.max(0, Math.min(shown.length - 1, n + (e.key === "ArrowDown" ? 1 : -1))));
              } else if (e.key === "Escape" && open) {
                e.stopPropagation();
                setOpen(false);
              }
            }}
          />
        </InputGroup>
      </Field>
      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border bg-popover shadow-lg">
          <ul id={`${id}-list`} role="listbox" aria-label={t("products")} className="max-h-80 overflow-y-auto p-1.5">
            {shown.map((p, n) => (
              <li
                key={p.id}
                id={`${id}-${n}`}
                role="option"
                aria-selected={n === at}
                aria-disabled={blocked(p) || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAt(n)}
                onClick={() => pick(p)}
                className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5", n === at && "bg-muted", blocked(p) && "cursor-default opacity-60")}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium wrap-break-word">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.barcode ?? "—"}{p.unit ? ` · ${p.unit}` : ""}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end text-xs">
                  <Money paisa={p[priceField]} className="text-sm" />
                  {p.stock !== null && <span className={p.stock > 0 ? "text-muted-foreground" : "text-danger-text"}>{t("pieces", { count: p.stock })}</span>}
                </span>
              </li>
            ))}
          </ul>
          {(shown.length === 0 || found.length > SHOWN) && (
            <p role="status" className="border-t px-4 py-2.5 text-sm text-muted-foreground first:border-0">
              {products === null ? t("loading") : shown.length === 0 ? t("noResults") : t("moreMatches", { count: found.length - SHOWN })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
