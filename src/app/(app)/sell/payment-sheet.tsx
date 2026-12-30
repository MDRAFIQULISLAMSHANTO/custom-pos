"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { BadgePercent, CalendarClock, HandCoins, Landmark, Phone, Plus, Ticket, Wallet, X, type Icon } from "@/components/icons";
import { formatBDT, tryTaka, toTakaInput } from "@/lib/money";
import { parseError } from "@/lib/errors";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useErrorMessage } from "@/hooks/use-rpc";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CollectMethod, PriceType, SalePaymentMethod } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Money } from "@/components/app/money";
import { MoneyInput } from "@/components/app/money-input";
import { ChoiceChip, ChoiceChips } from "@/components/app/tabs";
import { COLLECT_METHODS } from "@/components/app/account-payment";
import type { RegisterCustomer } from "./register";

export type PaymentLine = { method: SalePaymentMethod; amount_paisa: number; cash_received_paisa?: number; reference?: string };
/** Money toward the customer's account, taken with the bill: old due first, the rest kept as credit. */
export type AccountPayment = { method: CollectMethod; amount_paisa: number; reference?: string };

type Other = {
  method: Exclude<SalePaymentMethod, "cash">;
  amount: string;
  reference: string;
  /** Voucher only: its value once the code is checked. */
  voucherValue?: number;
  voucherError?: string;
  checking?: boolean;
};
type Account = { on: boolean; amount: string; method: CollectMethod; reference: string };
/** A promo code the server accepted for this cart. */
export type AppliedPromo = { code: string; name: string; discount: number };
export type CartItem = { product_id: string; qty: number; is_incentive: boolean };

const OTHER_METHODS: Other["method"][] = ["bkash", "nagad", "rocket", "card_bank", "voucher", "due"];
const METHOD_ICON: Record<Other["method"], Icon> = {
  bkash: Phone, nagad: Phone, rocket: Phone, card_bank: Landmark, voucher: Ticket, due: CalendarClock, credit: Wallet,
};
const normalCode = (code: string) => code.toUpperCase().replace(/\s/g, "");

/**
 * SL4: one or more payment methods. Cash is always what's left after the other
 * methods, so the payments add up to the bill; cash received above that is change.
 * With a saved customer the sheet also takes old due, spends store credit, and can
 * keep the change as credit.
 */
export function PaymentSheet({
  open,
  onOpenChange,
  shopId,
  total: subtotal,
  items,
  priceType,
  customer,
  busy,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  /** The cart before any promo. */
  total: number;
  items: CartItem[];
  priceType: PriceType;
  customer: RegisterCustomer | null;
  busy: boolean;
  onComplete: (payments: PaymentLine[], account: AccountPayment | null, promoCode: string | null) => void;
}) {
  const t = useTranslations("sell");
  const tc = useTranslations("common");
  const errorMessage = useErrorMessage();
  const isMobile = useIsMobile();
  const [others, setOthers] = useState<Other[]>([]);
  const [received, setReceived] = useState("");
  const [account, setAccount] = useState<Account>({ on: false, amount: "", method: "cash", reference: "" });
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoChecking, setPromoChecking] = useState(false);
  // What the customer pays: the cart less the promo. Every method below works on this.
  const total = subtotal - (promo?.discount ?? 0);

  const balance = customer?.due ?? 0;
  const oldDue = Math.max(0, balance);
  const credit = Math.max(0, -balance);
  const methods = credit > 0 ? (["credit", ...OTHER_METHODS] as Other["method"][]) : OTHER_METHODS;

  const otherPaisa = others.map((o) => tryTaka(o.amount) ?? 0);
  const otherTotal = otherPaisa.reduce((a, b) => a + b, 0);
  const billCash = Math.max(0, total - otherTotal);
  const billOnDue = others.some((o) => o.method === "due" && (tryTaka(o.amount) ?? 0) > 0);
  // Old due can't be paid while this bill adds new due: the server refuses that mix.
  const accountActive = Boolean(customer) && account.on && !billOnDue;
  const accountPaisa = accountActive ? tryTaka(account.amount) : 0;
  const accountCash = accountActive && account.method === "cash" ? (accountPaisa ?? 0) : 0;
  const cashToTake = billCash + accountCash;
  const receivedPaisa = received.trim() === "" ? cashToTake : tryTaka(received);
  const change = receivedPaisa !== null ? receivedPaisa - cashToTake : 0;

  const dueWithoutCustomer = billOnDue && !customer;
  const invalidOther = others.some((o) => { const v = tryTaka(o.amount); return v === null || v <= 0; });
  const creditOver = others.some((o) => o.method === "credit" && (tryTaka(o.amount) ?? 0) > credit);
  const voucherBad = others.some((o) => o.method === "voucher" && (o.voucherValue === undefined || (tryTaka(o.amount) ?? 0) > o.voucherValue));
  const accountInvalid = accountActive && (accountPaisa === null || accountPaisa <= 0);
  const over = otherTotal > total;
  const valid = !invalidOther && !over && !dueWithoutCustomer && !creditOver && !voucherBad && !accountInvalid
    && receivedPaisa !== null && receivedPaisa >= cashToTake;

  const quick = useMemo(() => {
    if (cashToTake <= 0) return [];
    const steps = [5000, 10000, 50000, 100000];
    const set = new Set<number>([cashToTake]);
    for (const s of steps) set.add(Math.ceil(cashToTake / s) * s);
    return [...set].sort((a, b) => a - b).slice(0, 4);
  }, [cashToTake]);

  const payments: PaymentLine[] = [
    ...others.map((o, i) => ({
      method: o.method,
      amount_paisa: otherPaisa[i] ?? 0,
      reference: o.method === "voucher" ? normalCode(o.reference) : o.reference || undefined,
    })).filter((p) => p.amount_paisa > 0),
    // The cash handed over pays the account part first; the rest is what the bill received.
    ...(billCash > 0 ? [{ method: "cash" as const, amount_paisa: billCash, cash_received_paisa: (receivedPaisa ?? cashToTake) - accountCash }] : []),
  ];
  const accountPayment: AccountPayment | null = accountActive && accountPaisa && accountPaisa > 0
    ? { method: account.method, amount_paisa: accountPaisa, reference: account.method === "cash" ? undefined : account.reference || undefined }
    : null;

  const update = (i: number, patch: Partial<Other>) => setOthers((os) => os.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const addMethod = (method: Other["method"]) => {
    const rest = Math.max(0, total - otherTotal);
    const amount = method === "credit" ? Math.min(credit, rest) : method === "voucher" ? 0 : rest;
    setOthers((os) => [...os, { method, amount: amount > 0 ? toTakaInput(amount) : "", reference: "" }]);
  };

  const checkVoucher = async (i: number) => {
    const o = others[i];
    if (!o || !o.reference.trim()) return;
    update(i, { checking: true, voucherError: undefined });
    const { data, error } = await supabaseBrowser().rpc("check_voucher", { p_shop_id: shopId, p_code: o.reference });
    if (error) {
      update(i, { checking: false, voucherValue: undefined, voucherError: errorMessage(parseError(error)) });
      return;
    }
    const v = data as { code: string; amount_paisa: number };
    const rest = Math.max(0, total - (otherTotal - (otherPaisa[i] ?? 0)));
    update(i, { checking: false, reference: v.code, voucherValue: Number(v.amount_paisa), amount: toTakaInput(Math.min(Number(v.amount_paisa), rest)) });
  };

  const applyPromo = async () => {
    if (!promoCode.trim()) return;
    setPromoChecking(true);
    setPromoError(null);
    const { data, error } = await supabaseBrowser().rpc("check_promo", {
      p_shop_id: shopId, p_code: promoCode, p_customer_id: customer?.id ?? null, p_price_type: priceType, p_items: items,
    });
    setPromoChecking(false);
    if (error) {
      setPromoError(errorMessage(parseError(error)));
      return;
    }
    const p = data as { code: string; name: string; discount_paisa: number };
    // The other methods were sized for the old total: start them again from the new one.
    setOthers([]);
    setReceived("");
    setPromo({ code: p.code, name: p.name, discount: Number(p.discount_paisa) });
    setPromoOpen(false);
    setPromoCode("");
  };
  const removePromo = () => {
    setPromo(null);
    setOthers([]);
    setReceived("");
  };

  const keepChange = () => {
    const current = accountActive && account.method === "cash" ? accountPaisa ?? 0 : 0;
    setAccount({ on: true, method: "cash", amount: toTakaInput(current + change), reference: "" });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={isMobile ? "bottom" : "right"} className="flex max-h-[92dvh] flex-col gap-0 rounded-t-3xl p-0 sm:max-w-md md:h-dvh md:max-h-none md:rounded-none md:rounded-l-3xl data-[side=right]:md:max-w-4xl">
        {/* The sheet's close button sits in this corner, so the total stops short of it. */}
        <SheetHeader className="border-b py-4 pr-16 pl-5 md:pl-6">
          <SheetTitle className="flex items-baseline justify-between gap-3 font-display">
            <span>{t("payTitle")}</span>
            <Money paisa={total} className="figure-hero" tone="plain" />
          </SheetTitle>
        </SheetHeader>

        {/* Tablet: how it is paid on the left, the olive panel with the change on the right. */}
        <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[minmax(0,1fr)_18.5rem]">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 md:px-6 md:py-5">
          <div role="group" aria-label={t("methodsTitle")} className="hidden md:flex md:flex-col md:gap-2">
            <span className="field-label text-foreground">{t("methodsTitle")}</span>
            <div className="flex flex-wrap gap-2">
              {methods.map((m) => {
                const added = others.some((o) => o.method === m);
                const MethodIcon = METHOD_ICON[m];
                return (
                  <Button key={m} type="button" variant="outline" aria-pressed={added} className="px-4 aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-foreground" disabled={added || (m === "due" && !customer)} onClick={() => addMethod(m)}>
                    <MethodIcon /> {tc(`paymentMethod.${m}`)}
                  </Button>
                );
              })}
            </div>
            <p className="text-sm text-muted-foreground">{t("cashCoversRest")}{!customer && <> {t("dueNeedsCustomer")}</>}</p>
          </div>
          {promo ? (
            <section aria-label={t("promoTitle")} className="flex flex-col gap-1 rounded-2xl border border-primary bg-primary-soft p-4" data-testid="promo-applied">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-display text-sm font-medium">
                  <BadgePercent className="size-4 shrink-0" aria-hidden />
                  <span className="font-mono tracking-wider">{promo.code}</span>
                </span>
                <Button variant="ghost" size="icon-sm" onClick={removePromo} aria-label={t("promoRemove", { code: promo.code })}><X /></Button>
              </div>
              <span className="min-w-0 text-xs wrap-break-word text-muted-foreground">{promo.name}</span>
              <dl className="mt-1 flex flex-col gap-1 text-sm">
                <div className="flex items-center justify-between text-muted-foreground"><dt>{t("promoSubtotal")}</dt><dd><Money paisa={subtotal} tone="plain" /></dd></div>
                <div className="flex items-center justify-between font-semibold text-success-text"><dt>{t("promoDiscount")}</dt><dd className="money">{formatBDT(-promo.discount)}</dd></div>
              </dl>
            </section>
          ) : promoOpen ? (
            <section aria-label={t("promoTitle")} className="flex flex-col gap-2 rounded-2xl border p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-display text-sm font-medium"><BadgePercent className="size-4 text-subtle-foreground" aria-hidden />{t("promoTitle")}</span>
                <Button variant="ghost" size="icon-sm" onClick={() => { setPromoOpen(false); setPromoError(null); }} aria-label={tc("close")}><X /></Button>
              </div>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void applyPromo(); }}>
                <Input
                  value={promoCode}
                  onChange={(e) => { setPromoCode(e.target.value); setPromoError(null); }}
                  placeholder={t("promoCode")}
                  aria-label={t("promoCode")}
                  aria-invalid={Boolean(promoError)}
                  className="font-mono uppercase"
                  autoCapitalize="characters"
                  autoComplete="off"
                  maxLength={30}
                  autoFocus
                />
                <Button type="submit" variant="secondary" disabled={!promoCode.trim() || promoChecking}>{t("promoApply")}</Button>
              </form>
              {promoError && <p className="text-sm text-danger-text" role="alert">{promoError}</p>}
            </section>
          ) : priceType === "retail" ? (
            <Button type="button" variant="outline" className="self-start" onClick={() => setPromoOpen(true)}>
              <BadgePercent /> {t("promoAdd")}
            </Button>
          ) : null}

          {customer && (oldDue > 0 || credit > 0 || account.on) && (
            <section aria-label={t("accountTitle")} className="flex flex-col gap-3 rounded-2xl border bg-surface p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2 font-display text-sm font-medium">
                  <Wallet className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
                  <span className="min-w-0 wrap-break-word">{customer.name}</span>
                </span>
                {oldDue > 0 && <span className="font-display text-sm font-medium text-warning-text">{t("oldDue", { amount: formatBDT(oldDue) })}</span>}
                {credit > 0 && <span className="font-display text-sm font-medium text-success-text">{t("creditAvailable", { amount: formatBDT(credit) })}</span>}
              </div>
              {credit > 0 && !others.some((o) => o.method === "credit") && (
                <Button type="button" variant="outline" className="self-start" onClick={() => addMethod("credit")}>
                  <Wallet /> {t("useCredit")}
                </Button>
              )}
              {billOnDue && (oldDue > 0 || account.on) ? (
                <p className="text-xs text-muted-foreground">{t("accountBlockedByDue")}</p>
              ) : account.on ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="meta-label">{oldDue > 0 ? t("payOldDue") : t("addToCredit")}</span>
                    <Button variant="ghost" size="icon-sm" onClick={() => setAccount((a) => ({ ...a, on: false }))} aria-label={tc("remove")}><X /></Button>
                  </div>
                  <div className="flex gap-2">
                    <MoneyInput value={account.amount} onChange={(e) => setAccount((a) => ({ ...a, amount: e.target.value }))} aria-label={t("payOldDue")} aria-invalid={accountInvalid} />
                    {oldDue > 0 && <Button type="button" variant="secondary" onClick={() => setAccount((a) => ({ ...a, amount: toTakaInput(oldDue) }))}>{t("allDue")}</Button>}
                  </div>
                  <ChoiceChips type="single" value={account.method} onValueChange={(v) => v && setAccount((a) => ({ ...a, method: v as CollectMethod }))} aria-label={tc("method")}>
                    {COLLECT_METHODS.map((m) => <ChoiceChip key={m} value={m}>{tc(`paymentMethod.${m}`)}</ChoiceChip>)}
                  </ChoiceChips>
                  {account.method !== "cash" && (
                    <Input value={account.reference} onChange={(e) => setAccount((a) => ({ ...a, reference: e.target.value }))} placeholder={t("reference")} aria-label={t("reference")} className="font-mono" />
                  )}
                  {accountPaisa !== null && accountPaisa > oldDue && (
                    <p className="text-xs text-info-text">{t("extraAsCredit", { amount: formatBDT(accountPaisa - oldDue) })}</p>
                  )}
                </div>
              ) : oldDue > 0 ? (
                <Button type="button" variant="outline" className="self-start" onClick={() => setAccount({ on: true, amount: toTakaInput(oldDue), method: "cash", reference: "" })}>
                  <HandCoins /> {t("takeOldDue")}
                </Button>
              ) : null}
            </section>
          )}

          {others.map((o, i) => (
            <div key={`${o.method}-${i}`} className="flex flex-col gap-2 rounded-2xl border p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-display text-sm font-medium">
                  {o.method === "voucher" && <Ticket className="size-4 text-subtle-foreground" aria-hidden />}
                  {tc(`paymentMethod.${o.method}`)}
                </span>
                <Button variant="ghost" size="icon-sm" onClick={() => setOthers((os) => os.filter((_, j) => j !== i))} aria-label={tc("remove")}><X /></Button>
              </div>
              {o.method === "voucher" && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void checkVoucher(i); }}>
                  <Input
                    value={o.reference}
                    onChange={(e) => update(i, { reference: e.target.value, voucherValue: undefined, voucherError: undefined, amount: "" })}
                    placeholder={t("voucherCode")}
                    aria-label={t("voucherCode")}
                    aria-invalid={Boolean(o.voucherError)}
                    className="font-mono uppercase"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoFocus
                  />
                  <Button type="submit" variant="secondary" disabled={!o.reference.trim() || o.checking}>{t("checkVoucher")}</Button>
                </form>
              )}
              {o.method === "voucher" && o.voucherError && <p className="text-sm text-danger-text" role="alert">{o.voucherError}</p>}
              {(o.method !== "voucher" || o.voucherValue !== undefined) && (
                <MoneyInput
                  value={o.amount}
                  onChange={(e) => update(i, { amount: e.target.value })}
                  aria-label={tc("amount")}
                  aria-invalid={tryTaka(o.amount) === null || (o.method === "credit" && (tryTaka(o.amount) ?? 0) > credit)
                    || (o.voucherValue !== undefined && (tryTaka(o.amount) ?? 0) > o.voucherValue)}
                />
              )}
              {o.method === "credit" && (
                <p className={(tryTaka(o.amount) ?? 0) > credit ? "text-sm text-danger-text" : "text-xs text-muted-foreground"}>
                  {t("creditAvailable", { amount: formatBDT(credit) })}
                </p>
              )}
              {o.method === "voucher" && o.voucherValue !== undefined && (
                <p className="text-xs text-muted-foreground">
                  {t("voucherWorth", { amount: formatBDT(o.voucherValue) })}
                  {o.voucherValue - (tryTaka(o.amount) ?? 0) > 0 && (
                    <span className="block text-warning-text">{t("voucherLeftover", { amount: formatBDT(o.voucherValue - (tryTaka(o.amount) ?? 0)) })}</span>
                  )}
                </p>
              )}
              {o.method === "voucher" && o.voucherValue === undefined && !o.voucherError && (
                <p className="text-xs text-muted-foreground">{t("voucherCheckFirst")}</p>
              )}
              {o.method === "due" && !customer && <p className="text-sm text-danger-text">{t("dueNeedsCustomer")}</p>}
              {o.method !== "due" && o.method !== "credit" && o.method !== "voucher" && (
                <Input
                  value={o.reference}
                  onChange={(e) => update(i, { reference: e.target.value })}
                  placeholder={t("reference")}
                  aria-label={t("reference")}
                  className="font-mono"
                />
              )}
            </div>
          ))}

          {cashToTake > 0 && (
            <div className="flex flex-col gap-2 rounded-2xl border p-4">
              {accountCash > 0 ? (
                <dl className="flex flex-col gap-1 text-sm">
                  <div className="flex items-center justify-between text-muted-foreground"><dt>{t("cashForBill")}</dt><dd><Money paisa={billCash} tone="plain" /></dd></div>
                  <div className="flex items-center justify-between text-muted-foreground"><dt>{t("cashForAccount")}</dt><dd><Money paisa={accountCash} tone="plain" /></dd></div>
                  <div className="flex items-center justify-between border-t pt-1 font-semibold"><dt>{t("cashToTake")}</dt><dd><Money paisa={cashToTake} /></dd></div>
                </dl>
              ) : (
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold">{tc("paymentMethod.cash")}</span>
                  <Money paisa={cashToTake} className="font-semibold" />
                </div>
              )}
              <label className="flex flex-col gap-1">
                <span className="meta-label">{t("cashReceived")}</span>
                <MoneyInput value={received} onChange={(e) => setReceived(e.target.value)} placeholder={toTakaInput(cashToTake)} aria-invalid={receivedPaisa === null || (receivedPaisa ?? 0) < cashToTake} autoFocus={!isMobile} />
              </label>
              <div className="flex flex-wrap gap-2">
                {quick.map((q) => (
                  <Button key={q} type="button" variant="outline" size="sm" onClick={() => setReceived(toTakaInput(q))}>
                    {q === cashToTake ? t("exact") : formatBDT(q)}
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
              {methods.filter((m) => !others.some((o) => o.method === m)).map((m) => (
                <DropdownMenuItem key={m} onSelect={() => addMethod(m)} disabled={m === "due" && !customer}>
                  {tc(`paymentMethod.${m}`)}{m === "due" && !customer ? ` — ${t("dueNeedsCustomer")}` : ""}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <SheetFooter className="mt-0 gap-0 p-0 md:border-l md:bg-surface">
          <dl className="hidden flex-1 flex-col gap-2 overflow-y-auto p-5 text-sm md:flex">
            {payments.map((p, i) => (
              <div key={`${p.method}-${i}`} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{tc(`paymentMethod.${p.method}`)}</dt>
                <dd><Money paisa={p.amount_paisa} tone="plain" /></dd>
              </div>
            ))}
            {accountPayment && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t("cashForAccount")}</dt>
                <dd><Money paisa={accountPayment.amount_paisa} tone="plain" /></dd>
              </div>
            )}
          </dl>
          <div className="payable flex flex-col gap-3 px-5 pt-4 pb-[max(env(safe-area-inset-bottom),16px)] md:pb-5">
            {over && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">{t("overpaid", { amount: formatBDT(otherTotal - total) })}</p>}
            {cashToTake > 0 && change > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2" role="status">
                <span className="font-display text-sm font-medium">{t("changeDue")}</span>
                <span className="figure-hero money">{formatBDT(change)}</span>
                {customer && !billOnDue && (!accountActive || account.method === "cash") && (
                  <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 w-full py-1.5 whitespace-normal" onClick={keepChange}>
                    <Wallet /> {t("keepChange", { amount: formatBDT(change) })}
                  </Button>
                )}
              </div>
            )}
            <Button size="xl" className="payable-action h-auto min-h-[52px] py-2 whitespace-normal" disabled={!valid || busy} onClick={() => onComplete(payments, accountPayment, promo?.code ?? null)}>
              {busy ? t("completing") : accountPayment ? t("completeWithAccount", { amount: formatBDT(accountPayment.amount_paisa) }) : t("complete")}
            </Button>
          </div>
        </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  );
}
