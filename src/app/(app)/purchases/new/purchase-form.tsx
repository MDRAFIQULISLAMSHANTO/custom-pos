"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/app/card-section";
import { ItemsEditor, lineCostPaisa, linesValid, type EditorLine } from "@/components/app/items-editor";

export function PurchaseForm({ shopId, suppliers = [] }: { shopId: string; suppliers?: string[] }) {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [supplier, setSupplier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [busy, setBusy] = useState(false);
  const valid = linesValid(lines, { withCost: true });

  const submit = async () => {
    setBusy(true);
    const { data } = await run<{ id: string; purchase_no: number }>("create_purchase", {
      p_shop_id: shopId,
      p_supplier_name: supplier,
      p_supplier_invoice_no: invoiceNo,
      p_note: note || null,
      p_items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty, unit_cost_paisa: lineCostPaisa(l) })),
    }, { refresh: false });
    setBusy(false);
    if (data) {
      router.push(`/purchases/${data.id}`);
      router.refresh();
    }
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) void submit(); }}>
      <Section>
        <div className="grid gap-4 md:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="supplier">{t("supplier")}</FieldLabel>
            <Input id="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={t("supplierPlaceholder")} list="supplier-names" />
            {/* The name creates or finds the supplier, so offering the ones already
                on the books keeps one trader from becoming three. */}
            <datalist id="supplier-names">
              {suppliers.map((name) => <option key={name} value={name} />)}
            </datalist>
          </Field>
          <Field>
            <FieldLabel htmlFor="supplier-inv">{t("supplierInvoice")}</FieldLabel>
            <Input id="supplier-inv" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
          </Field>
        </div>
      </Section>
      <Section title={t("items")}>
        <ItemsEditor lines={lines} onChange={setLines} owners={[shopId]} stockShopId={shopId} withCost addLabel={t("addItem")} />
      </Section>
      <Section>
        <Field>
          <FieldLabel htmlFor="note">{tc("note")}</FieldLabel>
          <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tc("notePlaceholder")} />
        </Field>
      </Section>
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={!valid || busy}>{busy ? tc("saving") : t("save")}</Button>
      </div>
    </form>
  );
}
