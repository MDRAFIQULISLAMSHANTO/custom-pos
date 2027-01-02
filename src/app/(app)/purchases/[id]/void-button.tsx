"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ban } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SaveButton } from "@/components/app/save-button";

export function VoidPurchaseButton({ id, no }: { id: string; no: string }) {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Ban /> {t("void")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <form className="contents" onSubmit={async (e) => {
            e.preventDefault();
            if (!reason.trim() || busy) return;
            setBusy(true);
            const { error } = await run("void_purchase", { p_purchase_id: id, p_reason: reason.trim() }, { success: t("voidDone", { no }) });
            setBusy(false);
            if (!error) setOpen(false);
          }}>
            <DialogHeader>
              <DialogTitle>{t("voidTitle", { no })}</DialogTitle>
              <DialogDescription>{t("voidBody")}</DialogDescription>
            </DialogHeader>
            <Field missing={t("voidReasonHint")}>
              <FieldLabel htmlFor="void-reason">{t("voidReason")}</FieldLabel>
              <Input id="void-reason" value={reason} required onChange={(e) => setReason(e.target.value)} autoFocus />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
              <SaveButton type="submit" variant="destructive" ready={Boolean(reason.trim())} disabled={busy}>{t("void")}</SaveButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
