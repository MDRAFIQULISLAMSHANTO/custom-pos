"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/app/card-section";
import { ItemsEditor, linesValid, type EditorLine } from "@/components/app/items-editor";

export function ReturnForm({ shopId, depotId }: { shopId: string; depotId: string }) {
  const t = useTranslations("returns");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = linesValid(lines, { limitToStock: true });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setBusy(true);
        const { data } = await run<{ id: string }>("create_shop_return", {
          p_shop_id: shopId,
          p_note: note || null,
          p_items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty, condition: l.condition })),
        }, { success: t("sent"), refresh: false });
        setBusy(false);
        if (data) {
          router.push(`/returns/${data.id}`);
          router.refresh();
        }
      }}
    >
      <Section title={t("items")}>
        <ItemsEditor lines={lines} onChange={setLines} owners={[depotId]} stockShopId={shopId} limitToStock withCondition priceField="wholesale_price_paisa" addLabel={t("addItem")} />
      </Section>
      <Section>
        <Field>
          <FieldLabel htmlFor="ret-note">{tc("note")}</FieldLabel>
          <Textarea id="ret-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tc("notePlaceholder")} />
        </Field>
      </Section>
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={!valid || busy}>{busy ? tc("saving") : t("send")}</Button>
      </div>
    </form>
  );
}
