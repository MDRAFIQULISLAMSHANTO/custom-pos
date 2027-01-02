"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { BeforeAfter } from "@/components/app/before-after";
import { SaveButton } from "@/components/app/save-button";
import { Segmented, SegmentedItem } from "@/components/app/tabs";

/** The depot's part of a partnership shop's profit. Zero is a share; "not set" is not. */
export function ShareForm({ shopId, current }: { shopId: string; current: number | null }) {
  const t = useTranslations("shops");
  const { run } = useRpc();
  const [set, setSet] = useState(current !== null);
  const [text, setText] = useState(current === null ? "" : String(current));
  const [busy, setBusy] = useState(false);
  const pct = /^\d{1,3}(\.\d{1,2})?$/.test(text.trim()) && Number(text) <= 100 ? Number(text) : null;
  const split = (v: number | null) => (v === null ? t("notSet") : t("shareSplit", { depot: String(v), shop: String(Math.round((100 - v) * 100) / 100) }));
  const ready = !set || pct !== null;
  return (
    <form className="flex flex-col gap-5" onSubmit={async (e) => {
      e.preventDefault();
      if (!ready || busy) return;
      setBusy(true);
      await run("set_business_rule", { p_key: "partnership_profit_share_pct", p_shop_id: shopId, p_value: set ? pct : null }, { success: t("shareSaved") });
      setBusy(false);
    }}>
      <Segmented type="single" value={set ? "set" : "none"} onValueChange={(v) => v && setSet(v === "set")} aria-label={t("tabs.share")} className="w-full">
        <SegmentedItem value="set" className="flex-1">{t("shareSet")}</SegmentedItem>
        <SegmentedItem value="none" className="flex-1">{t("shareNotSet")}</SegmentedItem>
      </Segmented>
      {set && (
        <Field className="md:max-w-60">
          <FieldLabel htmlFor="share-pct">{t("sharePct")}</FieldLabel>
          <Input id="share-pct" inputMode="decimal" required value={text} aria-invalid={(text !== "" && pct === null) || undefined} onChange={(e) => setText(e.target.value)} />
          {text !== "" && pct === null && <p role="alert" className="text-sm text-danger-text">{t("shareInvalid")}</p>}
        </Field>
      )}
      <BeforeAfter before={{ label: t("now"), value: split(current) }} after={{ label: t("afterChange"), value: split(set ? pct : null) }} />
      <p className="text-sm text-muted-foreground">{t("shareNote")}</p>
      <SaveButton type="submit" className="self-end" ready={ready} disabled={busy}>{t("shareSave")}</SaveButton>
    </form>
  );
}
