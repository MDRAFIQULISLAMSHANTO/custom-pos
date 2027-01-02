"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { formatBDT } from "@/lib/money";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/app/card-section";
import { ItemsEditor, linesValid, type EditorLine } from "@/components/app/items-editor";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";

export function ReturnForm({ shopId, depotId, owes }: { shopId: string; depotId: string; owes: number }) {
  const t = useTranslations("returns");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { data } = await run<{ id: string }>("create_shop_return", {
      p_shop_id: shopId,
      p_note: note.trim() || null,
      p_items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty, condition: l.condition })),
    }, { success: t("sent"), refresh: false });
    setBusy(false);
    if (data) {
      router.push(`/returns/${data.id}`);
      router.refresh();
    }
  };
  return (
    <div data-form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Section>
        <div className="flex flex-col gap-5">
          <ItemsEditor lines={lines} onChange={setLines} owners={[depotId]} stockShopId={shopId} limitToStock withCondition priceField="wholesale_price_paisa" addLabel={t("addItem")} />
          <Field>
            <FieldLabel htmlFor="ret-note">{tc("note")}</FieldLabel>
            <Textarea id="ret-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tc("notePlaceholder")} />
          </Field>
        </div>
      </Section>
      <Section title={t("thisReturn")} className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-5">
          <Sums items={[
            { label: t("units"), value: lines.reduce((a, l) => a + l.qty, 0), strong: true },
            { label: t("youOwe"), value: formatBDT(owes) },
          ]} />
          <p className="text-sm text-muted-foreground">{t("sendHint")}</p>
          <SaveButton size="lg" ready={linesValid(lines, { limitToStock: true })} disabled={busy} onClick={() => void save()}>{busy ? tc("saving") : t("send")}</SaveButton>
        </div>
      </Section>
    </div>
  );
}
