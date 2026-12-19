"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import type { ShopType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/app/card-section";
import { ItemsEditor, linesValid, type EditorLine } from "@/components/app/items-editor";

export type BillingMode = "on_arrival" | "after_sale";

export function InvoiceForm({ depotId, shops, initialShop }: {
  depotId: string;
  shops: { id: string; name: string; type: ShopType; billing: BillingMode }[];
  initialShop: string;
}) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [shopId, setShopId] = useState(initialShop);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [busy, setBusy] = useState(false);
  const shop = shops.find((s) => s.id === shopId);
  const valid = Boolean(shopId) && linesValid(lines, { limitToStock: true });

  const submit = async () => {
    setBusy(true);
    const { data } = await run<{ id: string; invoice_no: number }>("create_depot_invoice", {
      p_shop_id: shopId,
      p_note: note || null,
      p_items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
    }, { success: undefined, refresh: false });
    setBusy(false);
    if (data) {
      router.push(`/invoices/${data.id}`);
      router.refresh();
    }
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) void submit(); }}>
      <Section>
        <Field>
          <FieldLabel htmlFor="inv-shop">{t("toShop")}</FieldLabel>
          <NativeSelect id="inv-shop" value={shopId} onChange={(e) => setShopId(e.target.value)} className="max-w-sm" required>
            <NativeSelectOption value="">{t("pickShop")}</NativeSelectOption>
            {shops.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.name} · {tc(`shopType.${s.type}`)}</NativeSelectOption>)}
          </NativeSelect>
          {shop && (
            <FieldDescription>
              {`${t(`billing.${shop.billing}`)}: ${t(`billingHint.${shop.billing}`)}`}
            </FieldDescription>
          )}
        </Field>
      </Section>
      <Section title={t("items")}>
        <ItemsEditor lines={lines} onChange={setLines} owners={[depotId]} stockShopId={depotId} limitToStock priceField="wholesale_price_paisa" addLabel={t("addItem")} />
      </Section>
      <Section>
        <Field>
          <FieldLabel htmlFor="inv-note">{tc("note")}</FieldLabel>
          <Textarea id="inv-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tc("notePlaceholder")} />
        </Field>
      </Section>
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={!valid || busy}>{busy ? tc("saving") : t("send")}</Button>
      </div>
    </form>
  );
}
