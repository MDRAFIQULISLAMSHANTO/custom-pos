"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRpc } from "@/hooks/use-rpc";
import { docNo } from "@/lib/doc-no";
import { formatBDT } from "@/lib/money";
import type { ShopType } from "@/lib/types";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/app/card-section";
import { ItemsEditor, linesOverStock, linesSum, linesValid, type EditorLine } from "@/components/app/items-editor";
import { Notice } from "@/components/app/notice";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";

export type BillingMode = "on_arrival" | "after_sale";

export function InvoiceForm({ depotId, shops, initialShop }: {
  depotId: string;
  shops: { id: string; name: string; type: ShopType; billing: BillingMode; owes: number }[];
  initialShop: string;
}) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [shopId, setShopId] = useState(shops.some((s) => s.id === initialShop) ? initialShop : "");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [busy, setBusy] = useState(false);
  const shop = shops.find((s) => s.id === shopId);
  const over = linesOverStock(lines);
  const ready = Boolean(shop) && linesValid(lines, { limitToStock: true });
  const { units, total } = linesSum(lines, "wholesale_price_paisa");
  const after = shop ? shop.owes + (shop.billing === "on_arrival" ? total : 0) : null;

  const submit = async () => {
    setBusy(true);
    const { data } = await run<{ id: string; invoice_no: number }>("create_depot_invoice", {
      p_shop_id: shopId,
      p_note: note || null,
      p_items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
    }, { refresh: false });
    if (!data) { setBusy(false); return; }
    toast.success(t("sent", { no: docNo("invoice", data.invoice_no) }));
    router.push(`/invoices/${data.id}`);
    router.refresh();
  };

  return (
    <form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit(); }}>
      <Section>
        <div className="flex flex-col gap-5">
          {over && <Notice tone="warning">{t("overStock")}</Notice>}
          <Field missing={tc("chooseOne")} className="md:max-w-sm">
            <FieldLabel htmlFor="inv-shop">{t("toShop")}</FieldLabel>
            <NativeSelect id="inv-shop" value={shopId} onChange={(e) => setShopId(e.target.value)} required>
              <NativeSelectOption value="">{t("pickShop")}</NativeSelectOption>
              {shops.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.name} · {tc(`shopType.${s.type}`)}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <ItemsEditor lines={lines} onChange={setLines} owners={[depotId]} stockShopId={depotId} limitToStock />
          <Field>
            <FieldLabel htmlFor="inv-note">{tc("note")}</FieldLabel>
            <Textarea id="inv-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tc("notePlaceholder")} />
          </Field>
        </div>
      </Section>
      <Section title={t("summary")} className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-5">
          <Sums items={[{ label: t("units"), value: units }, { label: t("invoiceTotal"), value: formatBDT(total), strong: true }]} />
          <Sums items={[
            { label: t("owesNow"), value: shop ? formatBDT(shop.owes) : "—" },
            { label: t("owesAfter"), value: after === null ? "—" : formatBDT(after), strong: true },
          ]} />
          {shop?.billing === "after_sale" && <p className="text-sm text-muted-foreground">{t("billingHint.after_sale")}</p>}
          <SaveButton type="submit" size="lg" className="w-full" ready={ready} reason={over ? t("overStock") : undefined} disabled={busy}>
            {busy ? tc("saving") : t("send")}
          </SaveButton>
        </div>
      </Section>
    </form>
  );
}
