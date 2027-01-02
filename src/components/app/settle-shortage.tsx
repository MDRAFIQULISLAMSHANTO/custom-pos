"use client";

import { docNo } from "@/lib/doc-no";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SaveButton } from "@/components/app/save-button";

const OUTCOMES = ["resend", "write_off", "restock", "checking"] as const;
type Outcome = (typeof OUTCOMES)[number];
const LOST = ["lost_on_way", "broken_on_way"] as const;
const CHECKING = ["waiting_driver", "shop_recount", "disagree"] as const;

/** The depot closes a short delivery: found, lost, kept, or still being checked. */
export function SettleShortage({ shortageId, product, shop, qty }: { shortageId: string; product: string; shop: string; qty: number }) {
  const t = useTranslations("shortage");
  const tc = useTranslations("common");
  const { run, refreshing } = useRpc();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>("resend");
  const [count, setCount] = useState(String(qty));
  const [reason, setReason] = useState("");
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const checking = outcome === "checking";
  const n = /^\d{1,9}$/.test(count.trim()) ? Number(count) : 0;
  const needsReason = checking || outcome === "write_off";
  const valid = (checking ? owner !== "" : n >= 1 && n <= qty) && (!needsReason || reason !== "");

  const submit = async () => {
    setBusy(true);
    if (checking) {
      const { error } = await run("mark_shortage_checking", { p_shortage_id: shortageId, p_reason: reason, p_owner: owner }, { success: t("savedChecking") });
      if (!error) setOpen(false);
    } else {
      const { data, error } = await run<{ invoice_no: number | null }>("settle_shortage",
        { p_shortage_id: shortageId, p_outcome: outcome, p_qty: n, p_reason: outcome === "write_off" ? reason : null });
      if (!error) {
        toast.success(data?.invoice_no ? t("sentAgain", { no: docNo("invoice", data.invoice_no) }) : t("settled"));
        setOpen(false);
      }
    }
    setBusy(false);
  };

  return (
    <>
      <Button size="sm" variant="outline" className="self-start md:self-center" disabled={refreshing}
        onClick={() => { setOutcome("resend"); setCount(String(qty)); setReason(""); setOwner(""); setOpen(true); }}>
        {t("settle")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("title", { product })}</DialogTitle>
            <DialogDescription>{t("missing", { count: qty, shop })}</DialogDescription>
          </DialogHeader>
          <form id="settle-shortage" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid && !busy) void submit(); }}>
            <Field>
              <FieldLabel htmlFor="shortage-outcome">{t("what")}</FieldLabel>
              <NativeSelect id="shortage-outcome" value={outcome} onChange={(e) => { setOutcome(e.target.value as Outcome); setReason(""); }}>
                {OUTCOMES.map((o) => <NativeSelectOption key={o} value={o}>{t(`outcome.${o}`)}</NativeSelectOption>)}
              </NativeSelect>
              <FieldDescription>{t(`hint.${outcome}`, { shop })}</FieldDescription>
            </Field>
            {!checking && (
              <Field>
                <FieldLabel htmlFor="shortage-qty">{t("pieces")}</FieldLabel>
                <Input id="shortage-qty" inputMode="numeric" autoComplete="off" value={count} onChange={(e) => setCount(e.target.value)} required aria-invalid={count !== "" && (n < 1 || n > qty)} className="w-32" />
                {qty > 1 && <FieldDescription>{t("piecesHint", { max: qty })}</FieldDescription>}
              </Field>
            )}
            {needsReason && (
              <Field>
                <FieldLabel htmlFor="shortage-reason">{checking ? t("whyOpen") : t("reason")}</FieldLabel>
                <NativeSelect id="shortage-reason" required value={reason} onChange={(e) => setReason(e.target.value)}>
                  <NativeSelectOption value="">{t("choose")}</NativeSelectOption>
                  {(checking ? CHECKING : LOST).map((r) => <NativeSelectOption key={r} value={r}>{t(`reasons.${r}`)}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
            )}
            {checking && (
              <Field>
                <FieldLabel htmlFor="shortage-owner">{t("whoNext")}</FieldLabel>
                <NativeSelect id="shortage-owner" required value={owner} onChange={(e) => setOwner(e.target.value)}>
                  <NativeSelectOption value="">{t("choose")}</NativeSelectOption>
                  <NativeSelectOption value="depot">{t("owner.depot")}</NativeSelectOption>
                  <NativeSelectOption value="shop">{shop}</NativeSelectOption>
                </NativeSelect>
              </Field>
            )}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton type="submit" form="settle-shortage" ready={valid} disabled={busy}>{t(`action.${outcome}`)}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
