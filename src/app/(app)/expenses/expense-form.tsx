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
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/app/date-input";
import { MoneyInput } from "@/components/app/money-input";
import { SaveButton } from "@/components/app/save-button";

export type Expense = { id: string; category: string; amount_paisa: number; spent_on: string; note: string | null; shift_id: string | null };

export function ExpenseButton({ shopId, expense, compact, variant, drawer }: {
  /** Cash expenses may be paid from the open drawer (the `expenses_from_drawer` rule). */
  drawer?: boolean;
  shopId: string; expense?: Expense; compact?: boolean; variant?: "default" | "outline" }) {
  const t = useTranslations("expenses");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(expense?.category ?? "");
  const [amount, setAmount] = useState(expense ? toTakaInput(expense.amount_paisa) : "");
  const [date, setDate] = useState(expense?.spent_on ?? todayDhaka());
  const [note, setNote] = useState(expense?.note ?? "");
  const [fromDrawer, setFromDrawer] = useState(Boolean(expense?.shift_id));
  const [busy, setBusy] = useState(false);
  const paisa = tryTaka(amount);
  const showDrawer = drawer || Boolean(expense?.shift_id);
  const ready = Boolean(category.trim() && paisa && paisa > 0 && date);
  /** Opens on the saved expense, not on what was typed and then cancelled. */
  const start = () => {
    if (expense) {
      setCategory(expense.category);
      setAmount(toTakaInput(expense.amount_paisa));
      setDate(expense.spent_on);
      setNote(expense.note ?? "");
      setFromDrawer(Boolean(expense.shift_id));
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
          <form id="expense-form" className="flex flex-col gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (!ready) return;
            setBusy(true);
            const { error } = await run("save_expense", {
              p_id: expense?.id ?? null, p_shop_id: shopId, p_category: category, p_amount_paisa: paisa, p_spent_on: date, p_note: note || null,
              p_from_drawer: showDrawer ? fromDrawer : null,
            }, { success: t("saved") });
            setBusy(false);
            if (!error) {
              setOpen(false);
              if (!expense) { setCategory(""); setAmount(""); setNote(""); setFromDrawer(false); }
            }
          }}>
            <Field><FieldLabel htmlFor="x-amount">{tc("amount")}</FieldLabel><MoneyInput id="x-amount" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-invalid={amount !== "" && (!paisa || paisa <= 0)} /></Field>
            <Field><FieldLabel htmlFor="x-cat">{t("category")}</FieldLabel><Input id="x-cat" value={category} onChange={(e) => setCategory(e.target.value)} placeholder={t("categoryPlaceholder")} required list="expense-categories" /></Field>
            <datalist id="expense-categories">
              {t("suggestions").split(",").map((c) => <option key={c} value={c} />)}
            </datalist>
            <Field><FieldLabel htmlFor="x-date">{t("spentOn")}</FieldLabel><DateInput id="x-date" value={date} max={todayDhaka()} onChange={(e) => setDate(e.target.value)} required className="w-44" /></Field>
            <Field><FieldLabel htmlFor="x-note">{t("what")}</FieldLabel><Input id="x-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            {showDrawer && (
              <div className="flex items-start gap-3">
                <Checkbox id="x-drawer" checked={fromDrawer} onCheckedChange={(v) => setFromDrawer(v === true)} className="mt-0.5" />
                <label htmlFor="x-drawer" className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{t("fromDrawer")}</span>
                  <span className="text-xs text-muted-foreground">{t("fromDrawerHint")}</span>
                </label>
              </div>
            )}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton type="submit" form="expense-form" ready={ready} disabled={busy}>{busy ? tc("saving") : t("save")}</SaveButton>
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
