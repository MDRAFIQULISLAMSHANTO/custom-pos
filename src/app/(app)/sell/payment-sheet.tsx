"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { formatBDT, tryTaka, toTakaInput } from "@/lib/money";
import { useIsMobile } from "@/hooks/use-mobile";
import type { SalePaymentMethod } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Money } from "@/components/app/money";
import { MoneyInput } from "@/components/app/money-input";
import type { RegisterCustomer } from "./register";

export type PaymentLine = { method: SalePaymentMethod; amount_paisa: number; cash_received_paisa?: number; reference?: string };

type Other = { method: Exclude<SalePaymentMethod, "cash">; amount: string; reference: string };
const OTHER_METHODS: Other["method"][] = ["bkash", "nagad", "rocket", "card_bank", "due"];

/**
 * SL4: one or more payment methods. Cash is always what's left after the other
 * methods, so the payments add up to the bill; cash received above that is change.
 */
export function PaymentSheet({
  open,
  onOpenChange,
  total,
  customer,
  busy,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number;
  customer: RegisterCustomer | null;
  busy: boolean;
  onComplete: (payments: PaymentLine[]) => void;
}) {
  const t = useTranslations("sell");
  const tc = useTranslations("common");
  const isMobile = useIsMobile();
  const [others, setOthers] = useState<Other[]>([]);
  const [received, setReceived] = useState("");

  const otherPaisa = others.map((o) => tryTaka(o.amount) ?? 0);
  const otherTotal = otherPaisa.reduce((a, b) => a + b, 0);
  const cashAmount = Math.max(0, total - otherTotal);
  const receivedPaisa = received.trim() === "" ? cashAmount : tryTaka(received);
  const change = receivedPaisa !== null ? receivedPaisa - cashAmount : 0;
  const dueWithoutCustomer = others.some((o) => o.method === "due" && (tryTaka(o.amount) ?? 0) > 0) && !customer;
  const invalidOther = others.some((o) => { const v = tryTaka(o.amount); return v === null || v <= 0; });
  const over = otherTotal > total;
  const valid = !invalidOther && !over && !dueWithoutCustomer && receivedPaisa !== null && receivedPaisa >= cashAmount;

  const quick = useMemo(() => {
    if (cashAmount <= 0) return [];
    const steps = [5000, 10000, 50000, 100000];
    const set = new Set<number>([cashAmount]);
    for (const s of steps) set.add(Math.ceil(cashAmount / s) * s);
    return [...set].sort((a, b) => a - b).slice(0, 4);
  }, [cashAmount]);

  const payments: PaymentLine[] = [
    ...others.map((o, i) => ({ method: o.method, amount_paisa: otherPaisa[i] ?? 0, reference: o.reference || undefined })).filter((p) => p.amount_paisa > 0),
    ...(cashAmount > 0 ? [{ method: "cash" as const, amount_paisa: cashAmount, cash_received_paisa: receivedPaisa ?? cashAmount }] : []),
  ];

  const addMethod = (method: Other["method"]) =>
    setOthers((os) => [...os, { method, amount: toTakaInput(Math.max(0, total - otherTotal)), reference: "" }]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={isMobile ? "bottom" : "right"} className="flex max-h-[92dvh] flex-col gap-0 rounded-t-3xl p-0 sm:max-w-md md:h-dvh md:max-h-none md:rounded-none data-[side=right]:md:max-w-3xl">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-baseline justify-between font-display">
            <span>{t("payTitle")}</span>
            <Money paisa={total} className="figure-hero" tone="plain" />
          </SheetTitle>
        </SheetHeader>

        {/* Tablet: Odoo-style, methods as tiles on the left, what is being paid on the right. */}
        <div className="flex min-h-0 flex-1 md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
        <div role="group" aria-label={t("methodsTitle")} className="hidden md:flex md:flex-col md:gap-2 md:overflow-y-auto md:border-r md:bg-surface md:p-4">
          <span className="field-label">{t("methodsTitle")}</span>
          <p className="text-xs text-muted-foreground">{t("cashCoversRest")}</p>
          {OTHER_METHODS.map((m) => {
            const added = others.some((o) => o.method === m);
            return (
              <Button key={m} type="button" variant="outline" size="xl" className={added ? "justify-start border-primary bg-primary-soft" : "justify-start"} disabled={added || (m === "due" && !customer)} onClick={() => addMethod(m)}>
                {tc(`paymentMethod.${m}`)}
              </Button>
            );
          })}
          {!customer && <p className="text-xs text-muted-foreground">{t("dueNeedsCustomer")}</p>}
        </div>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {others.map((o, i) => (
            <div key={`${o.method}-${i}`} className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{tc(`paymentMethod.${o.method}`)}</span>
                <Button variant="ghost" size="icon-sm" onClick={() => setOthers((os) => os.filter((_, j) => j !== i))} aria-label={tc("remove")}><X /></Button>
              </div>
              <MoneyInput
                value={o.amount}
                onChange={(e) => setOthers((os) => os.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                aria-label={tc("amount")}
                aria-invalid={tryTaka(o.amount) === null}
              />
              {o.method !== "due" ? (
                <Input
                  value={o.reference}
                  onChange={(e) => setOthers((os) => os.map((x, j) => (j === i ? { ...x, reference: e.target.value } : x)))}
                  placeholder={t("reference")}
                  aria-label={t("reference")}
                  className="font-mono"
                />
              ) : !customer ? (
                <p className="text-sm text-danger-text">{t("dueNeedsCustomer")}</p>
              ) : null}
            </div>
          ))}

          {cashAmount > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold">{tc("paymentMethod.cash")}</span>
                <Money paisa={cashAmount} className="font-semibold" />
              </div>
              <label className="flex flex-col gap-1">
                <span className="meta-label">{t("cashReceived")}</span>
                <MoneyInput value={received} onChange={(e) => setReceived(e.target.value)} placeholder={toTakaInput(cashAmount)} aria-invalid={receivedPaisa === null || (receivedPaisa ?? 0) < cashAmount} autoFocus={!isMobile} />
              </label>
              <div className="flex flex-wrap gap-2">
                {quick.map((q) => (
                  <Button key={q} type="button" variant="secondary" size="sm" onClick={() => setReceived(toTakaInput(q))}>
                    {q === cashAmount ? t("exact") : formatBDT(q)}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="self-start md:hidden"><Plus /> {t("addMethod")}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {OTHER_METHODS.filter((m) => !others.some((o) => o.method === m)).map((m) => (
                <DropdownMenuItem key={m} onSelect={() => addMethod(m)} disabled={m === "due" && !customer}>
                  {tc(`paymentMethod.${m}`)}{m === "due" && !customer ? ` — ${t("dueNeedsCustomer")}` : ""}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        </div>

        <SheetFooter className="gap-3 border-t px-5 py-4">
          {over && <p className="text-sm text-danger-text">{t("overpaid", { amount: formatBDT(otherTotal - total) })}</p>}
          {cashAmount > 0 && change > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-success-soft px-4 py-3 text-success-text" role="status">
              <span className="text-sm font-semibold">{t("changeDue")}</span>
              <span className="figure-hero money">{formatBDT(change)}</span>
            </div>
          )}
          <Button size="xl" disabled={!valid || busy} onClick={() => onComplete(payments)}>
            {busy ? t("completing") : t("complete")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
