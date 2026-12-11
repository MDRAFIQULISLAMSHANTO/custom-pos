"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import JsBarcode from "jsbarcode";
import { Printer } from "lucide-react";
import type { Product } from "@/lib/types";
import { formatBDT } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Section } from "@/components/app/card-section";

const SIZES = {
  "38x25": { w: 38, h: 25 },
  "50x30": { w: 50, h: 30 },
  "60x40": { w: 60, h: 40 },
} as const;
type Size = keyof typeof SIZES;

function Barcode({ value, height }: { value: string; height: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, value, { format: /^\d{13}$/.test(value) ? "EAN13" : "CODE128", displayValue: true, fontSize: 10, height, margin: 0, width: 1.2 });
    } catch {
      JsBarcode(ref.current, value, { format: "CODE128", displayValue: true, fontSize: 10, height, margin: 0, width: 1.2 });
    }
  }, [value, height]);
  return <svg ref={ref} className="max-w-full" />;
}

export function LabelSheet({ products }: { products: Product[] }) {
  const t = useTranslations("products.labels");
  const tc = useTranslations("common");
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [size, setSize] = useState<Size>("38x25");
  const [showPrice, setShowPrice] = useState(true);
  const [q, setQ] = useState("");
  const labels = useMemo(
    () => products.flatMap((p) => Array.from({ length: copies[p.id] ?? 0 }, (_, i) => ({ p, key: `${p.id}-${i}` }))),
    [products, copies],
  );
  const dim = SIZES[size];
  const shown = products.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.barcode ?? "").includes(q));

  return (
    <>
      <style>{`@media print { @page { margin: 4mm; } }`}</style>
      <div className="flex flex-col gap-4 print:hidden">
        <Section>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1">
              <span className="meta-label">{t("size")}</span>
              <NativeSelect value={size} onChange={(e) => setSize(e.target.value as Size)} className="w-36">
                {Object.keys(SIZES).map((s) => <NativeSelectOption key={s} value={s}>{s} mm</NativeSelectOption>)}
              </NativeSelect>
            </label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={showPrice} onCheckedChange={setShowPrice} /> {t("showPrice")}</label>
            <Input placeholder={tc("searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            <Button className="ml-auto" disabled={!labels.length} onClick={() => window.print()}><Printer /> {t("print")} ({labels.length})</Button>
          </div>
        </Section>
        <div className="overflow-hidden rounded-xl border bg-background">
          <ul className="divide-y">
            {shown.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{p.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{p.barcode ?? t("noBarcode")}</span>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <span className="sr-only">{t("copies")}</span>
                  <Input
                    inputMode="numeric"
                    disabled={!p.barcode}
                    className="h-9 w-20 text-center"
                    value={copies[p.id] ?? ""}
                    placeholder="0"
                    onChange={(e) => setCopies((c) => ({ ...c, [p.id]: Math.min(500, Number(e.target.value.replace(/\D/g, "")) || 0) }))}
                  />
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="hidden flex-wrap gap-[2mm] print:flex">
        {labels.map(({ p, key }) => (
          <div
            key={key}
            className="flex flex-col items-center justify-center overflow-hidden border border-dashed border-[#d4d4d4] text-center text-black"
            style={{ width: `${dim.w}mm`, height: `${dim.h}mm`, padding: "1mm", breakInside: "avoid" }}
          >
            <span className="w-full truncate text-[9px] leading-tight font-semibold">{p.name}</span>
            {p.barcode && <Barcode value={p.barcode} height={Math.round(dim.h * 1.2)} />}
            {showPrice && <span className="text-[10px] font-bold">{formatBDT(p.retail_price_paisa)}</span>}
          </div>
        ))}
      </div>
    </>
  );
}
