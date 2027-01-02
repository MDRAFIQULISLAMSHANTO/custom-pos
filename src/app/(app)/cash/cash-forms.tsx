"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatBDT, tryTaka, toTakaInput } from "@/lib/money";
import { todayDhaka } from "@/lib/dates";
import { useRpc } from "@/hooks/use-rpc";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Money } from "@/components/app/money";
import { DateInput } from "@/components/app/date-input";
import { MoneyInput } from "@/components/app/money-input";
import { SaveButton } from "@/components/app/save-button";

/** CL1: staff enter counted cash without seeing the expected amount. */
export function CashCloseForm({ shopId }: { shopId: string }) {
  const t = useTranslations("cash");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [amount, setAmount] = useState("");
  const [confirm, setConfirm] = useState(false);
  const paisa = tryTaka(amount);
  return (
    <>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (paisa !== null && paisa >= 0) setConfirm(true); }}>
        <Field>
          <FieldLabel htmlFor="cash-counted">{t("counted")}</FieldLabel>
          <MoneyInput id="cash-counted" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-invalid={amount !== "" && (paisa === null || paisa < 0)} className="h-12 max-w-64 text-lg" />
        </Field>
        <SaveButton type="submit" size="lg" className="self-start" ready={paisa !== null && paisa >= 0}>{t("submit")}</SaveButton>
      </form>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle", { amount: formatBDT(paisa ?? 0) })}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => run("submit_cash_close", { p_shop_id: shopId, p_counted_cash_paisa: paisa, p_note: null }, { success: t("submitted") })}>
              {t("submit")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function DateParam({ value }: { value: string }) {
  const t = useTranslations("cash");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="field-box flex w-fit flex-col">
      <span className="box-label">{t("date")}</span>
      <DateInput
        value={value}
        max={todayDhaka()}
        className="w-44"
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set("date", e.target.value);
          router.replace(`${pathname}?${next.toString()}`);
        }}
      />
    </label>
  );
}

/** CL2: compare the app's total for a method with the provider statement. */
export function StatementRow({ shopId, date, row }: { shopId: string; date: string; row: { method: string; app_total_paisa: number; statement_total_paisa: number | null; difference_paisa: number | null } }) {
  const t = useTranslations("cash");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [value, setValue] = useState(row.statement_total_paisa === null ? "" : toTakaInput(row.statement_total_paisa));
  const paisa = tryTaka(value);
  return (
    <li data-form className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-col">
        <span className="text-sm font-semibold">{tc(`paymentMethod.${row.method}` as never)}</span>
        <span className="text-xs text-muted-foreground">{t("appTotal")} <Money paisa={row.app_total_paisa} /></span>
      </div>
      <div className="flex items-center gap-2">
        <MoneyInput value={value} onChange={(e) => setValue(e.target.value)} className="w-36" required aria-label={t("statementTotal")} placeholder={t("statementTotal")} />
        <SaveButton size="sm" variant="outline" ready={paisa !== null && paisa >= 0}
          onClick={() => run("save_statement_check", { p_shop_id: shopId, p_date: date, p_method: row.method, p_statement_total_paisa: paisa }, { success: t("statementSaved") })}>
          {t("saveStatement")}
        </SaveButton>
        <span className="w-28 text-right text-sm font-semibold">
          {row.difference_paisa === null ? "—" : <Money paisa={row.difference_paisa} signed className={row.difference_paisa === 0 ? "text-success-text" : ""} />}
        </span>
      </div>
    </li>
  );
}
