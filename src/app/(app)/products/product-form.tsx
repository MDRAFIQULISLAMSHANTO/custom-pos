"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Barcode, Pencil, Plus } from "@/components/icons";
import { tryTaka, toTakaInput } from "@/lib/money";
import { inStoreBarcode } from "@/lib/barcode";
import type { Category, Company, Product, Unit } from "@/lib/types";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { MoneyInput } from "@/components/app/money-input";
import { SaveButton } from "@/components/app/save-button";

export function ProductFormButton({
  ownerShopId,
  product,
  compact,
  defaultReorder,
  variant,
  named,
  companies = [],
  categories = [],
  units = [],
}: {
  variant?: "default" | "outline";
  /** The button says "Edit product" instead of showing a pencil. */
  named?: boolean;
  /** Companies to pick from: the active ones, plus the product's own if it is no longer active. */
  companies?: Company[];
  /** Categories to pick from, by the same rule. */
  categories?: Category[];
  /** Units of measure from Settings, by the same rule. */
  units?: Unit[];
  ownerShopId: string;
  product?: Product;
  compact?: boolean;
  defaultReorder: number;
}) {
  const t = useTranslations("products");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const initial = () => ({
    name: product?.name ?? "",
    barcode: product?.barcode ?? "",
    unit: product?.unit ?? (units.some((u) => u.is_active && u.name === "pcs") ? "pcs" : (units.find((u) => u.is_active)?.name ?? "pcs")),
    purchase: product ? toTakaInput(product.purchase_price_paisa) : "",
    wholesale: product ? toTakaInput(product.wholesale_price_paisa) : "",
    retail: product ? toTakaInput(product.retail_price_paisa) : "",
    reorder: product?.reorder_level?.toString() ?? "",
    active: product?.is_active ?? true,
    company: product?.company_id ?? "",
    category: product?.category_id ?? "",
  });
  const [form, setForm] = useState(initial);
  // Opened again after a save or a cancel, the form shows the product as it is now,
  // or blank for a new one: never what was typed last time.
  const openForm = () => {
    setForm(initial());
    setOpen(true);
  };
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  // The active units, plus the product's own when it is no longer active (or not on the list).
  const unitOptions = units.filter((u) => u.is_active || u.name === form.unit).map((u) => u.name);
  if (!unitOptions.includes(form.unit)) unitOptions.unshift(form.unit);
  const purchase = tryTaka(form.purchase);
  const wholesale = tryTaka(form.wholesale);
  const retail = tryTaka(form.retail);
  const valid = Boolean(form.name.trim()) && purchase !== null && wholesale !== null && retail !== null && purchase >= 0 && wholesale >= 0 && retail >= 0
    && (form.reorder === "" || /^\d+$/.test(form.reorder));

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    const { error } = await run("upsert_product", {
      p_id: product?.id ?? null,
      p_owner_shop_id: ownerShopId,
      p_name: form.name,
      p_barcode: form.barcode,
      p_unit: form.unit,
      p_purchase_price_paisa: purchase,
      p_wholesale_price_paisa: wholesale,
      p_retail_price_paisa: retail,
      p_reorder_level: form.reorder === "" ? null : Number(form.reorder),
      p_is_active: form.active,
      p_company_id: form.company || null,
      p_category_id: form.category || null,
    }, { success: t("created") });
    setBusy(false);
    if (!error) setOpen(false);
  };

  return (
    <>
      {/* 36px of ink, but the tappable area reaches past the glyph: a denser
          row is worth more than a bigger icon, and a thumb should not have to
          find the pencil. */}
      {compact ? (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={openForm}
          aria-label={tc("edit")}
          className="relative before:absolute before:-inset-2 before:content-['']"
        >
          <Pencil />
        </Button>
      ) : (
        <Button variant={variant} onClick={openForm}>{named ? <><Pencil /> {t("editTitle")}</> : <><Plus /> {t("add")}</>}</Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{product ? t("editTitle") : t("addTitle")}</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Field>
              <FieldLabel htmlFor="p-name">{t("name")}</FieldLabel>
              <Input id="p-name" value={form.name} onChange={(e) => set("name", e.target.value)} required autoFocus />
            </Field>
            {(companies.length > 0 || categories.length > 0) && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
                {categories.length > 0 && (
                  <Field>
                    <FieldLabel htmlFor="p-category">{tc("category")}</FieldLabel>
                    <NativeSelect id="p-category" value={form.category} onChange={(e) => set("category", e.target.value)} className="w-full">
                      <NativeSelectOption value="">{tc("noCategory")}</NativeSelectOption>
                      {categories.filter((c) => c.is_active || c.id === form.category).map((c) => (
                        <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                )}
                {companies.length > 0 && (
                  <Field>
                    <FieldLabel htmlFor="p-company">{t("company")}</FieldLabel>
                    <NativeSelect id="p-company" value={form.company} onChange={(e) => set("company", e.target.value)} className="w-full">
                      <NativeSelectOption value="">{t("noCompany")}</NativeSelectOption>
                      {companies.filter((c) => c.is_active || c.id === form.company).map((c) => (
                        <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr] sm:gap-3">
              <Field>
                <FieldLabel htmlFor="p-barcode">{t("barcode")}</FieldLabel>
                <div className="flex gap-2">
                  <Input id="p-barcode" value={form.barcode} onChange={(e) => set("barcode", e.target.value.trim())} className="min-w-0 flex-1 font-mono" />
                  {!form.barcode && (
                    <Button type="button" variant="outline" onClick={() => set("barcode", inStoreBarcode())}><Barcode /> {t("generateBarcode")}</Button>
                  )}
                </div>
                <FieldDescription>{t("barcodeHint")}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="p-unit">{t("unit")}</FieldLabel>
                <NativeSelect id="p-unit" value={form.unit} onChange={(e) => set("unit", e.target.value)} className="w-full">
                  {unitOptions.map((u) => (
                    <NativeSelectOption key={u} value={u}>{u}</NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="p-purchase">{t("purchasePrice")}</FieldLabel>
                <MoneyInput id="p-purchase" value={form.purchase} onChange={(e) => set("purchase", e.target.value)} required aria-invalid={form.purchase !== "" && purchase === null} />
              </Field>
              <Field>
                <FieldLabel htmlFor="p-wholesale">{t("wholesalePrice")}</FieldLabel>
                <MoneyInput id="p-wholesale" value={form.wholesale} onChange={(e) => set("wholesale", e.target.value)} required aria-invalid={form.wholesale !== "" && wholesale === null} />
              </Field>
              <Field>
                <FieldLabel htmlFor="p-retail">{t("retailPrice")}</FieldLabel>
                <MoneyInput id="p-retail" value={form.retail} onChange={(e) => set("retail", e.target.value)} required aria-invalid={form.retail !== "" && retail === null} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="p-reorder">{t("reorderLevel")}</FieldLabel>
              <Input id="p-reorder" inputMode="numeric" value={form.reorder} onChange={(e) => set("reorder", e.target.value.replace(/\D/g, ""))} className="w-32" />
              <FieldDescription>{t("reorderHint", { level: defaultReorder })}</FieldDescription>
            </Field>
            <label className="flex items-center gap-3 text-sm">
              <Switch checked={form.active} onCheckedChange={(v) => set("active", v)} /> {t("active")}
            </label>
            {product && <p className="text-sm text-muted-foreground">{t("priceNote")}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
              <SaveButton type="submit" ready={valid} disabled={busy}>{busy ? tc("saving") : t("saveProduct")}</SaveButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
