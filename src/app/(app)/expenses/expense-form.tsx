"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ban, Pencil, Plus } from "@/components/icons";
import { tryTaka, toTakaInput } from "@/lib/money";
import { todayDhaka } from "@/lib/dates";
import { useRpc } from "@/hooks/use-rpc";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/app/money-input";

export type Expense = { id: string; category: string; amount_paisa: number; spent_on: string; note: string | null };

export function ExpenseButton({ shopId, expense, compact, variant }: { shopId: string; expense?: Expense; compact?: boolean; variant?: "default" | "outline" }) {
  const t = useTranslations("expenses");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(expense?.category ?? "");
  const [amount, setAmount] = useState(expense ? toTakaInput(expense.amount_paisa) : "");
  const [date, setDate] = useState(expense?.spent_on ?? todayDhaka());
  const [note, setNote] = useState(expense?.note ?? "");
  const paisa = tryTaka(amount);
  /** Opens on the saved expense, not on what was typed and then cancelled. */
  const start = () => {
    if (expense) {
      setCategory(expense.category);
      setAmount(toTakaInput(expense.amount_paisa));
      setDate(expense.spent_on);
      setNote(expense.note ?? "");
    }
    setOpen(true);
  };
  return (
    <>
      {compact ? (
        <Button variant="ghost" size="icon-sm" onClick={start} aria-label={tc("edit")}><Pencil /></Button>
      ) : (
        <Button variant={variant} onClick={start}><Plus /> {t("add")}</Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{expense ? t("editTitle") : t("addTitle")}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4">
            <Field><FieldLabel htmlFor="x-cat">{t("category")}</FieldLabel><Input id="x-cat" value={category} onChange={(e) => setCategory(e.target.value)} placeholder={t("categoryPlaceholder")} list="expense-categories" /></Field>
            <datalist id="expense-categories">
              {t("suggestions").split(",").map((c) => <option key={c} value={c} />)}
            </datalist>
            <Field><FieldLabel htmlFor="x-amount">{tc("amount")}</FieldLabel><MoneyInput id="x-amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <Field><FieldLabel htmlFor="x-date">{t("spentOn")}</FieldLabel><Input id="x-date" type="date" value={date} max={todayDhaka()} onChange={(e) => setDate(e.target.value)} className="w-44" /></Field>
            <Field><FieldLabel htmlFor="x-note">{tc("note")}</FieldLabel><Input id="x-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <Button disabled={!category.trim() || !paisa || paisa <= 0} onClick={async () => {
              const { error } = await run("save_expense", { p_id: expense?.id ?? null, p_shop_id: shopId, p_category: category, p_amount_paisa: paisa, p_spent_on: date, p_note: note || null }, { success: t("saved") });
              if (!error) {
                setOpen(false);
                if (!expense) { setCategory(""); setAmount(""); setNote(""); }
              }
            }}>{tc("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function VoidExpenseButton({ id }: { id: string }) {
  const t = useTranslations("expenses");
  const tc = useTranslations("common");
  const { run } = useRpc();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={t("void")}><Ban /></Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("voidTitle")}</AlertDialogTitle></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => run("void_expense", { p_id: id }, { success: t("voided") })}>{t("void")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
