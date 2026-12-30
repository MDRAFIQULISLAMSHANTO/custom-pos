"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Papa from "papaparse";
import { Download } from "@/components/icons";
import { tryTaka } from "@/lib/money";
import { useRpc, useErrorMessage } from "@/hooks/use-rpc";
import { parseError } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Segmented, SegmentedItem } from "@/components/app/tabs";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/app/card-section";

type Mode = "products" | "opening";
type ResultRow = { row: number; error: string | null; action?: string; name?: string };

const TEMPLATES: Record<Mode, string> = {
  products: "name,barcode,unit,category,company,purchase_price,wholesale_price,retail_price,reorder_level,opening_qty\nSoybean Oil 1L,8901000000011,pcs,,,165.00,175.00,185.00,100,0\n",
  opening: "barcode,qty,unit_cost\n8901000000011,40,175.00\n",
};

function paisaOrNull(v: unknown) {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  return tryTaka(String(v));
}

export function ImportForm({ ownerShopId, stockShops }: { ownerShopId: string | null; stockShops: { id: string; name: string }[] }) {
  const t = useTranslations("products.import");
  const tErr = useTranslations("errors");
  const message = useErrorMessage();
  const { run } = useRpc();
  const [mode, setMode] = useState<Mode>(ownerShopId ? "products" : "opening");
  const [shopId, setShopId] = useState(stockShops[0]?.id ?? "");
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [results, setResults] = useState<ResultRow[] | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState(false);

  const payload = () =>
    (rows ?? []).map((r) =>
      mode === "products"
        ? {
            name: String(r.name ?? "").trim(),
            barcode: String(r.barcode ?? "").trim(),
            unit: String(r.unit ?? "pcs").trim(),
            category: String(r.category ?? "").trim(),
            company: String(r.company ?? "").trim(),
            purchase_price_paisa: paisaOrNull(r.purchase_price)?.toString() ?? "x",
            wholesale_price_paisa: paisaOrNull(r.wholesale_price)?.toString() ?? "x",
            retail_price_paisa: paisaOrNull(r.retail_price)?.toString() ?? "x",
            reorder_level: String(r.reorder_level ?? "").trim(),
            opening_qty: String(r.opening_qty ?? "0").trim() || "0",
          }
        : {
            barcode: String(r.barcode ?? "").trim(),
            qty: String(r.qty ?? "").trim(),
            unit_cost_paisa: r.unit_cost ? (paisaOrNull(r.unit_cost)?.toString() ?? "x") : "",
          },
    );

  const send = async (dryRun: boolean) => {
    setBusy(true);
    const { data, error } = await run<{ ok: boolean; applied: boolean; rows: ResultRow[] }>(
      mode === "products" ? "import_products" : "import_opening_stock",
      mode === "products"
        ? { p_owner_shop_id: ownerShopId, p_rows: payload(), p_dry_run: dryRun }
        : { p_shop_id: shopId, p_rows: payload(), p_dry_run: dryRun },
      { success: dryRun ? undefined : t("done"), refresh: !dryRun },
    );
    setBusy(false);
    if (error || !data) return;
    setResults(data.rows);
    setOk(data.ok);
    if (data.applied) setRows(null);
  };

  const onFile = (file: File | undefined) => {
    setResults(null);
    setOk(false);
    setFileError(false);
    if (!file) return setRows(null);
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase(),
      complete: (r) => (r.errors.length && !r.data.length ? setFileError(true) : setRows(r.data)),
      error: () => setFileError(true),
    });
  };

  const download = () => {
    const blob = new Blob([TEMPLATES[mode]], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = mode === "products" ? "products-template.csv" : "opening-stock-template.csv";
    a.click();
  };

  return (
    <div className="flex flex-col gap-4">
      <Section>
        <div className="flex flex-col gap-4">
          {ownerShopId && (
            <Segmented type="single" value={mode} onValueChange={(v) => { if (v) { setMode(v as Mode); setRows(null); setResults(null); } }}>
              <SegmentedItem value="products">{t("modeProducts")}</SegmentedItem>
              <SegmentedItem value="opening">{t("modeOpening")}</SegmentedItem>
            </Segmented>
          )}
          <p className="text-sm text-muted-foreground">{mode === "products" ? t("description") : t("openingDescription")}</p>
          {mode === "opening" && (
            <Field>
              <FieldLabel htmlFor="imp-shop">{t("shop")}</FieldLabel>
              <NativeSelect id="imp-shop" value={shopId} onChange={(e) => setShopId(e.target.value)} className="max-w-xs">
                {stockShops.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.name}</NativeSelectOption>)}
              </NativeSelect>
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="imp-file">{t("file")}</FieldLabel>
            <Input id="imp-file" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} className="max-w-sm pt-2" />
            {fileError && <FieldDescription className="text-danger-text">{t("badFile")}</FieldDescription>}
            {rows && <FieldDescription>{t("rows", { count: rows.length })}</FieldDescription>}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={download}><Download /> {t("template")}</Button>
            <Button variant="outline" disabled={!rows?.length || busy} onClick={() => send(true)}>{t("preview")}</Button>
            <Button disabled={!rows?.length || !ok || busy} onClick={() => send(false)}>{t("apply", { count: rows?.length ?? 0 })}</Button>
          </div>
        </div>
      </Section>

      {results && (
        <Section title={ok ? t("ok") : t("errorsFound")} bodyClassName="p-0">
          <ul className="divide-y">
            {results.map((r) => (
              <li key={r.row} className="flex items-center justify-between gap-3 px-4 py-2 text-sm md:px-6">
                <span>{t("row")} {r.row}{r.name ? ` · ${r.name}` : ""}</span>
                {r.error ? (
                  <Badge variant="danger">{tErr.has(r.error as never) ? message(parseError(r.error)) : r.error}</Badge>
                ) : (
                  <Badge variant={r.action === "update" ? "info" : "success"}>{r.action === "update" ? t("willUpdate") : r.action === "create" ? t("willCreate") : t("ok")}</Badge>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
