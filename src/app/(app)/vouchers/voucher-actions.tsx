"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ban, Plus, Printer, Ticket } from "@/components/icons";
import { formatBDT, tryTaka } from "@/lib/money";
import { todayDhaka } from "@/lib/dates";
import { useDates } from "@/hooks/use-dates";
import { useRpc } from "@/hooks/use-rpc";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/app/date-input";
import { MoneyInput } from "@/components/app/money-input";
import { SaveButton } from "@/components/app/save-button";

type Issued = { id: string; code: string; amount_paisa: number; expires_on: string | null };

const printVoucher = (id: string) => window.open(`/print/voucher/${id}`, "_blank", "noopener");

/** Feedback 11: a gift voucher worth a fixed amount, for one bill only. */
export function IssueVoucherButton({ shopId }: { shopId: string }) {
  const t = useTranslations("vouchers");
  const { formatDate } = useDates();
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [expires, setExpires] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const paisa = tryTaka(amount);

  const reset = () => { setAmount(""); setExpires(""); setNote(""); setIssued(null); };
  const issue = async () => {
    if (!paisa || paisa <= 0) return;
    setBusy(true);
    const { data } = await run<Issued>("issue_voucher", {
      p_shop_id: shopId, p_amount_paisa: paisa, p_expires_on: expires || null, p_note: note.trim() || null,
    });
    setBusy(false);
    if (data) setIssued(data);
  };

  return (
    <>
      <Button onClick={() => { reset(); setOpen(true); }}><Plus /> {t("issue")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          {issued ? (
            <>
              <DialogHeader>
                <DialogTitle>{t("issuedTitle")}</DialogTitle>
                <DialogDescription>{t("issuedBody")}</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed bg-surface px-4 py-5 text-center">
                <Ticket className="size-6 text-subtle-foreground" aria-hidden />
                <span className="font-mono text-2xl font-bold tracking-[0.2em]" data-testid="voucher-code">{issued.code}</span>
                <span className="money text-lg font-semibold">{formatBDT(issued.amount_paisa)}</span>
                <span className="text-xs text-muted-foreground">
                  {issued.expires_on ? t("validUntil", { date: formatDate(issued.expires_on) }) : t("noExpiry")}
                </span>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>{tc("close")}</Button>
                <Button onClick={() => printVoucher(issued.id)}><Printer /> {t("print")}</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{t("issueTitle")}</DialogTitle>
                <DialogDescription>{t("issueBody")}</DialogDescription>
              </DialogHeader>
              <form id="voucher-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void issue(); }}>
                <Field>
                  <FieldLabel htmlFor="v-amount">{t("amount")}</FieldLabel>
                  <MoneyInput id="v-amount" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus aria-invalid={amount !== "" && (paisa === null || paisa <= 0)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="v-expires">{t("expires")}</FieldLabel>
                  <DateInput id="v-expires" value={expires} min={todayDhaka()} onChange={(e) => setExpires(e.target.value)} className="w-44" />
                  <FieldDescription>{t("expiresHint")}</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="v-note">{t("note")}</FieldLabel>
                  <Input id="v-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} maxLength={120} />
                </Field>
              </form>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
                <SaveButton type="submit" form="voucher-form" ready={Boolean(paisa && paisa > 0)} disabled={busy}>{t("issue")}</SaveButton>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PrintVoucherButton({ id }: { id: string }) {
  const t = useTranslations("vouchers");
  return (
    <Button variant="ghost" size="icon-sm" onClick={() => printVoucher(id)} aria-label={t("print")}>
      <Printer />
    </Button>
  );
}

export function VoidVoucherButton({ id, code }: { id: string; code: string }) {
  const t = useTranslations("vouchers");
  const tc = useTranslations("common");
  const { run } = useRpc();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t("void", { code })}><Ban /></Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("voidTitle", { code })}</AlertDialogTitle>
          <AlertDialogDescription>{t("voidBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => run("void_voucher", { p_id: id }, { success: t("voided") })}>{t("voidConfirm")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
