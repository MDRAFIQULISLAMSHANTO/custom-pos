"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { formatBDT, tryTaka, toTakaInput } from "@/lib/money";
import type { CollectMethod } from "@/lib/types";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ChoiceChip, ChoiceChips } from "@/components/app/tabs";
import { MoneyInput } from "@/components/app/money-input";
import { SaveButton } from "@/components/app/save-button";

export const COLLECT_METHODS: CollectMethod[] = ["cash", "bkash", "nagad", "rocket", "card_bank"];

/** A customer's balance in words: due when positive, credit when negative. */
export function useBalanceText() {
  const t = useTranslations("customers");
  return (balance: number) =>
    balance > 0 ? t("balanceDue", { amount: formatBDT(balance) })
    : balance < 0 ? t("balanceCredit", { amount: formatBDT(-balance) })
    : t("balanceClear");
}

/**
 * CU3: money from a customer toward their account. It clears due first; anything
 * above the due (or all of it, when nothing is due) is kept as store credit.
 */
export function AccountPaymentDialog({
  open,
  onOpenChange,
  customerId,
  balance,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  /** + due, − credit. */
  balance: number;
  onSaved?: (balanceAfter: number) => void;
}) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const balanceText = useBalanceText();
  const { run } = useRpc();
  const [busy, setBusy] = useState(false);
  const due = Math.max(0, balance);
  const [method, setMethod] = useState<CollectMethod>("cash");
  const [amount, setAmount] = useState(due > 0 ? toTakaInput(due) : "");
  const [reference, setReference] = useState("");
  const paisa = tryTaka(amount);
  const extra = paisa !== null && paisa > due ? paisa - due : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{due > 0 ? t("paymentTitle") : t("advanceTitle")}</DialogTitle>
          <DialogDescription>{due > 0 ? balanceText(balance) : t("advanceHint", { balance: balanceText(balance) })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <ChoiceChips type="single" value={method} onValueChange={(v) => v && setMethod(v as CollectMethod)} aria-label={tc("method")}>
            {COLLECT_METHODS.map((m) => <ChoiceChip key={m} value={m}>{tc(`paymentMethod.${m}`)}</ChoiceChip>)}
          </ChoiceChips>
          <Field>
            <FieldLabel htmlFor="cp-amount">{tc("amount")}</FieldLabel>
            <div className="flex gap-2">
              <MoneyInput id="cp-amount" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus aria-invalid={amount !== "" && (paisa === null || paisa <= 0)} />
              {due > 0 && <Button type="button" variant="secondary" onClick={() => setAmount(toTakaInput(due))}>{t("allDue")}</Button>}
            </div>
          </Field>
          {extra > 0 && (
            <p className="rounded-xl bg-info-soft px-3 py-2 text-sm text-info-text" role="status">
              {due > 0 ? t("extraAsCredit", { amount: formatBDT(extra) }) : t("allAsCredit", { amount: formatBDT(extra) })}
            </p>
          )}
          {method !== "cash" && (
            <Field>
              <FieldLabel htmlFor="cp-ref">{tc("reference")}</FieldLabel>
              <Input id="cp-ref" value={reference} onChange={(e) => setReference(e.target.value)} className="font-mono" />
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tc("cancel")}</Button>
          <SaveButton
            ready={Boolean(paisa && paisa > 0)}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const { data } = await run<{ due_paisa: number }>("record_customer_payment", {
                p_customer_id: customerId, p_method: method, p_amount_paisa: paisa,
                p_reference: reference || null, p_allow_credit: true,
              });
              setBusy(false);
              if (data) {
                onOpenChange(false);
                toast.success(t("paymentSaved", { balance: balanceText(Number(data.due_paisa)) }));
                onSaved?.(Number(data.due_paisa));
              }
            }}
          >
            {tc("save")}
          </SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
