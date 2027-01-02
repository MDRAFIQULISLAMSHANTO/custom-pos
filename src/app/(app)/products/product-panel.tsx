"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Tags } from "@/components/icons";
import type { Product } from "@/lib/types";
import { useDates } from "@/hooks/use-dates";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BarcodeImage } from "@/components/app/barcode-image";
import { Money } from "@/components/app/money";
import { Sums } from "@/components/app/sums";

export type PricePoint = { id: string; effective_from: string; purchase_price_paisa?: number; wholesale_price_paisa: number; retail_price_paisa: number };

/** One product beside the list: its code, its prices now and what they were before. */
export function ProductPanel({ product, company, category, managedBy, stock, history, showCost, edit }: {
  product: Product;
  company: string | null;
  category: string | null;
  managedBy: string;
  stock: number;
  /** Newest first. */
  history: PricePoint[];
  showCost: boolean;
  edit?: ReactNode;
}) {
  const t = useTranslations("products");
  const tc = useTranslations("common");
  const { formatDate } = useDates();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
    const next = new URLSearchParams(params.toString());
    next.delete("product");
    router.replace(next.size ? `${pathname}?${next.toString()}` : pathname, { scroll: false });
  };
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <SheetContent className="gap-0 overflow-y-auto max-md:data-[side=right]:w-full sm:data-[side=right]:max-w-md">
        <SheetHeader className="border-b py-5 pr-14 pl-5 md:pl-6">
          <SheetTitle className="wrap-anywhere">{product.name}</SheetTitle>
          <SheetDescription>{product.is_active ? t("panelNote") : t("inactive")}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-6 px-5 py-5 md:px-6">
          {product.barcode ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border bg-white px-4 py-4 text-black">
              <div className="flex h-16 w-full justify-center"><BarcodeImage value={product.barcode} /></div>
              <span className="font-mono text-sm wrap-anywhere">{product.barcode}</span>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">{t("noBarcodeYet")}</p>
          )}
          <Sums items={[
            { label: t("company"), value: company ?? "—" },
            { label: tc("category"), value: category ?? "—" },
            { label: t("unit"), value: product.unit },
            { label: t("managedBy"), value: managedBy },
            { label: t("stock"), value: stock },
          ]} />
          <section aria-labelledby="panel-prices">
            <h3 id="panel-prices" className="mb-3 font-display text-base font-medium">{t("prices")}</h3>
            <Sums items={[
              ...(showCost ? [{ label: t("purchasePrice"), value: <Money paisa={product.purchase_price_paisa} /> }] : []),
              { label: t("wholesalePrice"), value: <Money paisa={product.wholesale_price_paisa} /> },
              { label: t("retailPrice"), value: <Money paisa={product.retail_price_paisa} />, strong: true },
            ]} />
          </section>
          <section aria-labelledby="panel-history">
            <h3 id="panel-history" className="mb-2 font-display text-base font-medium">{t("priceHistory")}</h3>
            {history.length === 0 ? <p className="text-sm text-muted-foreground">{t("noHistory")}</p> : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground">
                    <th scope="col" className="py-2 text-left font-medium">{t("from")}</th>
                    {showCost && <th scope="col" className="py-2 text-right font-medium">{t("cost")}</th>}
                    <th scope="col" className="py-2 text-right font-medium">{t("wholesale")}</th>
                    <th scope="col" className="py-2 text-right font-medium">{t("retail")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y border-t">
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 whitespace-nowrap">{formatDate(h.effective_from)}</td>
                      {showCost && <td className="money py-2 text-right"><Money paisa={h.purchase_price_paisa ?? 0} /></td>}
                      <td className="money py-2 text-right"><Money paisa={h.wholesale_price_paisa} /></td>
                      <td className="money py-2 text-right"><Money paisa={h.retail_price_paisa} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
        <SheetFooter className="sticky bottom-0 flex-row flex-wrap justify-end border-t bg-popover px-5 md:px-6">
          {product.barcode && (
            <Button variant="outline" asChild><Link href={`/products/labels?product=${product.id}`}><Tags /> {t("printLabel")}</Link></Button>
          )}
          {edit}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
