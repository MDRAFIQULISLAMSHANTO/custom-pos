"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, HandCoins, Pencil, UserPlus } from "@/components/icons";
import { tryTaka } from "@/lib/money";
import { useRpc } from "@/hooks/use-rpc";
import type { Customer } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/app/money-input";
import { CustomerForm } from "@/components/app/customer-form";
import { AccountPaymentDialog } from "@/components/app/account-payment";
import { useIsAdmin } from "@/components/app/context";

export function AddCustomerButton({ shopId }: { shopId: string }) {
  const t = useTranslations("customers");
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus /> {t("add")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("addTitle")}</DialogTitle></DialogHeader>
          <CustomerForm shopId={shopId} isAdmin={isAdmin} onCancel={() => setOpen(false)} onSaved={(id) => { setOpen(false); router.push(`/customers/${id}`); }} />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EditCustomerButton({ customer }: { customer: Customer }) {
  const t = useTranslations("customers");
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Pencil /> {t("editTitle")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("editTitle")}</DialogTitle></DialogHeader>
          <CustomerForm shopId={customer.shop_id} customer={customer} isAdmin={isAdmin} onCancel={() => setOpen(false)} onSaved={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** CU3: take money from a customer: due first, anything more is kept as credit. */
export function TakePaymentButton({ customerId, due }: { customerId: string; due: number }) {
  const t = useTranslations("customers");
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <Button onClick={() => { setKey((k) => k + 1); setOpen(true); }}>
        <HandCoins /> {due > 0 ? t("takePayment") : t("addCredit")}
      </Button>
      <AccountPaymentDialog key={key} open={open} onOpenChange={setOpen} customerId={customerId} balance={due} />
    </>
  );
}

/** What this customer owed on paper before the app. Closed once the shop has signed off its opening figures. */
export function OldDueButton({ customerId }: { customerId: string }) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const paisa = tryTaka(amount);
  return (
    <>
      <Button variant="outline" onClick={() => { setAmount(""); setNote(""); setOpen(true); }}><BookOpen /> {t("oldDue")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("oldDueTitle")}</DialogTitle>
            <DialogDescription>{t("oldDueBody")}</DialogDescription>
          </DialogHeader>
          <form id="old-due" className="flex flex-col gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (paisa === null || paisa < 0 || busy) return;
            setBusy(true);
            const { error } = await run("record_customer_opening_due", { p_customer_id: customerId, p_amount_paisa: paisa, p_note: note || null }, { success: t("oldDueSaved") });
            setBusy(false);
            if (!error) setOpen(false);
          }}>
            <Field><FieldLabel htmlFor="old-due-amount">{tc("amount")}</FieldLabel><MoneyInput id="old-due-amount" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
            <Field><FieldLabel htmlFor="old-due-note">{tc("note")}</FieldLabel><Input id="old-due-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <Button type="submit" form="old-due" disabled={paisa === null || paisa < 0 || busy}>{tc("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
