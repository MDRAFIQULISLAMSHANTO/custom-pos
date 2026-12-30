"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import JsBarcode from "jsbarcode";
import { Printer } from "@/components/icons";
import type { Category } from "@/lib/types";
import { barcodeFormat, type BarcodeType } from "@/lib/barcode";
import { formatBDT } from "@/lib/money";
import { useStored } from "@/hooks/use-stored";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Section } from "@/components/app/card-section";
import { EmptyState } from "@/components/app/empty-state";

export type LabelProduct = { id: string; name: string; barcode: string | null; retail: number; stock: number; categoryId: string | null };

const SIZES = {
  "30x20": { w: 30, h: 20 },
  "38x25": { w: 38, h: 25 },
  "40x30": { w: 40, h: 30 },
  "50x25": { w: 50, h: 25 },
  "50x30": { w: 50, h: 30 },
  "60x40": { w: 60, h: 40 },
  "75x50": { w: 75, h: 50 },
} as const;
type Size = keyof typeof SIZES;
type Options = {
  printer: "sheet" | "roll"; size: Size; across: 1 | 2 | 3; type: BarcodeType;
  name: boolean; price: boolean; number: boolean; shop: boolean;
};
const DEFAULTS: Options = { printer: "sheet", size: "38x25", across: 1, type: "auto", name: true, price: true, number: true, shop: false };
const PARTS = ["name", "price", "number", "shop"] as const;
/** Space between two labels that sit side by side on a roll. */
const ROLL_GAP = 2;
/** A bar this wide still scans off a 203 dpi label printer; wider only wastes label. */
const MODULE_MM = 0.33;

function Barcode({ value, type }: { value: string; type: BarcodeType }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    try {
      JsBarcode(svg, value, { format: barcodeFormat(value, type), displayValue: false, flat: true, margin: 0, width: 1, height: 40 });
      // One unit is one bar width, so the code keeps its natural size on a wide label.
      svg.style.width = `min(100%, ${svg.viewBox.baseVal.width * MODULE_MM}mm)`;
      svg.style.height = "100%";
    } catch {
      // Letters no barcode can carry, such as Bangla: the number is still printed.
      svg.replaceChildren();
    }
  }, [value, type]);
  return <svg ref={ref} preserveAspectRatio="none" aria-hidden />;
}

function Label({ product, options, shopName, outlined }: { product: LabelProduct; options: Options; shopName: string; outlined: boolean }) {
  const { w, h } = SIZES[options.size];
  const big = h >= 30;
  return (
    <div
      className={`flex shrink-0 flex-col items-center overflow-hidden bg-white text-center text-black ${outlined ? "border border-dashed border-input" : ""}`}
      style={{ width: `${w}mm`, height: `${h}mm`, padding: "1mm 1.5mm", breakInside: "avoid" }}
    >
      {options.shop && <span className="w-full shrink-0 truncate text-[7px] leading-[9px]">{shopName}</span>}
      {options.name && (
        <span className={`w-full shrink-0 font-semibold wrap-break-word ${big ? "line-clamp-2 text-[10px] leading-[12px]" : "line-clamp-1 text-[9px] leading-[11px]"}`}>{product.name}</span>
      )}
      {product.barcode && (
        <span className="flex min-h-0 w-full flex-1 justify-center py-[0.5mm]"><Barcode value={product.barcode} type={options.type} /></span>
      )}
      {options.number && product.barcode && <span className="shrink-0 font-mono text-[8px] leading-[9px]">{product.barcode}</span>}
      {options.price && <span className={`shrink-0 font-bold tabular-nums ${big ? "text-[13px] leading-[15px]" : "text-[10px] leading-[12px]"}`}>{formatBDT(product.retail)}</span>}
    </div>
  );
}

export function LabelSheet({ products, categories, shopName }: { products: LabelProduct[]; categories: Category[]; shopName: string }) {
  const t = useTranslations("products.labels");
  const tc = useTranslations("common");
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [stored, setOptions] = useStored<Options>("label-options", DEFAULTS);
  // A size this version no longer offers would break the page.
  const options = stored.size in SIZES ? stored : { ...stored, size: DEFAULTS.size };
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");

  const roll = options.printer === "roll";
  const dim = SIZES[options.size];
  const pageWidth = dim.w * options.across + ROLL_GAP * (options.across - 1);
  const labels = useMemo(
    () => products.flatMap((p) => Array.from({ length: copies[p.id] ?? 0 }, (_, i) => ({ p, key: `${p.id}-${i}` }))),
    [products, copies],
  );
  // On a roll every row of labels is one page; on a sheet they simply flow.
  const rows = useMemo(() => {
    const size = roll ? options.across : labels.length || 1;
    return Array.from({ length: Math.ceil(labels.length / size) }, (_, i) => labels.slice(i * size, (i + 1) * size));
  }, [labels, roll, options.across]);

  const term = q.trim().toLowerCase();
  const shown = products.filter((p) =>
    (!term || p.name.toLowerCase().includes(term) || (p.barcode ?? "").toLowerCase().includes(term))
    && (!category || (category === "none" ? !p.categoryId : p.categoryId === category)));
  const printable = shown.filter((p) => p.barcode);
  const missing = shown.length - printable.length;
  const fill = (count: (p: LabelProduct) => number) =>
    setCopies((c) => ({ ...c, ...Object.fromEntries(printable.map((p) => [p.id, Math.min(500, Math.max(0, count(p)))])) }));
  const sample = labels[0]?.p ?? printable[0];

  const select = (label: string, value: string, onChange: (v: string) => void, choices: { value: string; label: string }[]) => (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="meta-label">{label}</span>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} className="w-full">
        {choices.map((c) => <NativeSelectOption key={c.value} value={c.value}>{c.label}</NativeSelectOption>)}
      </NativeSelect>
    </label>
  );

  return (
    <>
      <style>{roll
        ? `@page { size: ${pageWidth}mm ${dim.h}mm; margin: 0; }`
        : `@page { size: A4; margin: 8mm; }`}</style>
      <div className="flex flex-col gap-4 print:hidden">
        <Section>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="flex min-w-0 flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                {select(t("printer"), options.printer, (v) => setOptions({ printer: v as Options["printer"] }), [
                  { value: "sheet", label: t("sheet") }, { value: "roll", label: t("roll") },
                ])}
                {select(t("size"), options.size, (v) => setOptions({ size: v as Size }), (Object.keys(SIZES) as Size[]).map((s) => (
                  { value: s, label: `${SIZES[s].w} × ${SIZES[s].h} mm` }
                )))}
                {select(t("barcodeType"), options.type, (v) => setOptions({ type: v as BarcodeType }), [
                  { value: "auto", label: t("auto") }, { value: "CODE128", label: t("code128") },
                ])}
                {roll && select(t("across"), String(options.across), (v) => setOptions({ across: Number(v) as Options["across"] }), [1, 2, 3].map((v) => (
                  { value: String(v), label: String(v) }
                )))}
              </div>
              <fieldset className="flex flex-col gap-2">
                <legend className="meta-label mb-2">{t("show")}</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-3">
                  {PARTS.map((k) => (
                    <label key={k} className="flex items-center gap-2 text-sm">
                      <Switch checked={options[k]} onCheckedChange={(v) => setOptions({ [k]: v })} /> {t(k === "shop" ? "shopName" : k)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="text-xs text-muted-foreground">{roll ? t("rollHint", { w: pageWidth, h: dim.h }) : t("sheetHint")}</p>
            </div>
            {sample && (
              <div className="flex min-w-0 flex-col gap-2">
                <span className="meta-label">{t("preview")}</span>
                <div className="flex w-full items-center justify-center rounded-lg border bg-surface p-4 lg:w-[90mm]">
                  <Label product={sample} options={options} shopName={shopName} outlined />
                </div>
              </div>
            )}
          </div>
        </Section>

        <div className="flex flex-col gap-3 rounded-xl border bg-surface px-3 py-2.5 md:flex-row md:flex-wrap md:items-end">
          <Input placeholder={tc("searchPlaceholder")} aria-label={tc("search")} value={q} onChange={(e) => setQ(e.target.value)} className="md:w-64" />
          {categories.length > 0 && (
            <NativeSelect aria-label={tc("category")} value={category} onChange={(e) => setCategory(e.target.value)} className="w-full md:w-52">
              <NativeSelectOption value="">{tc("allCategories")}</NativeSelectOption>
              {categories.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
              <NativeSelectOption value="none">{tc("noCategory")}</NativeSelectOption>
            </NativeSelect>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="bg-background" disabled={!printable.length} onClick={() => fill(() => 1)}>{t("fillOne")}</Button>
            <Button type="button" variant="outline" className="bg-background" disabled={!printable.length} onClick={() => fill((p) => p.stock)}>{t("fillStock")}</Button>
            {labels.length > 0 && <Button type="button" variant="ghost" onClick={() => setCopies({})}>{t("clear")}</Button>}
          </div>
          <Button className="md:ml-auto" disabled={!labels.length} onClick={() => window.print()}><Printer /> {t("print")} ({labels.length})</Button>
        </div>
        {missing > 0 && <p className="px-1 text-xs text-muted-foreground">{t("missing", { count: missing })}</p>}

        {shown.length === 0 ? <EmptyState title={tc("noMatch")} /> : (
          <div className="overflow-hidden rounded-xl border bg-background">
            <ul className="divide-y">
              {shown.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium wrap-break-word">{p.name}</span>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-mono">{p.barcode ?? t("noBarcode")}</span> · {tc("pieces", { count: p.stock })}
                    </span>
                  </div>
                  <Input
                    inputMode="numeric"
                    disabled={!p.barcode}
                    aria-label={`${t("copies")}: ${p.name}`}
                    className="w-20 shrink-0 text-center"
                    value={copies[p.id] || ""}
                    placeholder="0"
                    onChange={(e) => setCopies((c) => ({ ...c, [p.id]: Math.min(500, Number(e.target.value.replace(/\D/g, "")) || 0) }))}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="hidden print:block">
        {rows.map((row, i) => (
          <div
            key={row[0]!.key}
            className={roll ? "flex overflow-hidden" : "flex flex-wrap gap-[2mm]"}
            style={roll ? { gap: `${ROLL_GAP}mm`, height: `${dim.h}mm`, breakAfter: i < rows.length - 1 ? "page" : "auto" } : undefined}
          >
            {row.map(({ p, key }) => <Label key={key} product={p} options={options} shopName={shopName} outlined={!roll} />)}
          </div>
        ))}
      </div>
    </>
  );
}
