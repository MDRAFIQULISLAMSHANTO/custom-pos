"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SaveButton } from "@/components/app/save-button";
import { COUNT_REASONS } from "./reasons";

/** Approve a count, which corrects the stock once, or send it back to be counted again. */
export function DecideCount({ countId, differs }: { countId: string; differs: boolean }) {
  const t = useTranslations("stockCount");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [reason, setReason] = useState("");
  const [again, setAgain] = useState(false);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean, note: string) => {
    setBusy(true);
    const { error } = await run("decide_stock_count", { p_count_id: countId, p_approve: approve, p_note: note }, { success: approve ? t("approved") : t("rejected") });
    setBusy(false);
    if (!error) setAgain(false);
  };
  return (
    <div data-form className="flex flex-col gap-5">
      {differs && (
        <Field missing={t("chooseReason")}>
          <FieldLabel htmlFor="count-reason">{t("reason")}</FieldLabel>
          <NativeSelect id="count-reason" required value={reason} onChange={(e) => setReason(e.target.value)}>
            <NativeSelectOption value="">{t("pickReason")}</NativeSelectOption>
            {COUNT_REASONS.map((r) => <NativeSelectOption key={r} value={r}>{t(`reasons.${r}`)}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      )}
      <p className="text-sm text-muted-foreground">{differs ? t("changesOnce") : t("nothingChanges")}</p>
      <div className="flex flex-col gap-3">
        <SaveButton size="lg" ready={!differs || Boolean(reason)} disabled={busy} onClick={() => void decide(true, differs ? reason : "match")}>
          {differs ? t("approve") : t("approveMatch")}
        </SaveButton>
        <Button size="lg" variant="outline" onClick={() => setAgain(true)}>{t("reject")}</Button>
      </div>
      <Dialog open={again} onOpenChange={setAgain}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("recountTitle")}</DialogTitle>
            <DialogDescription>{t("recountBody")}</DialogDescription>
          </DialogHeader>
          <Field missing={tc("fillThis")}>
            <FieldLabel htmlFor="recount-why">{t("recountReason")}</FieldLabel>
            <Input id="recount-why" required maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAgain(false)}>{tc("cancel")}</Button>
            <SaveButton ready={Boolean(why.trim())} disabled={busy} onClick={() => void decide(false, why.trim())}>{busy ? tc("saving") : t("sendBack")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
