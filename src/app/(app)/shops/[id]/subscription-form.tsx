"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useDates } from "@/hooks/use-dates";
import { useRpc } from "@/hooks/use-rpc";
import { addDaysToDate, addMonthsToDate, businessDate, daysBetween, todayDhaka } from "@/lib/dates";
import { tryTaka } from "@/lib/money";
import type { Shop } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { BeforeAfter } from "@/components/app/before-after";
import { DateInput } from "@/components/app/date-input";
import { MoneyInput } from "@/components/app/money-input";
import { Notice } from "@/components/app/notice";
import { SaveButton } from "@/components/app/save-button";
import { Segmented, SegmentedItem } from "@/components/app/tabs";

type Change = "monthly" | "yearly" | "pause";

/**
 * Renew, pause or resume. Each choice says what the end date is now and what it
 * becomes, because "are you sure?" never told anyone what they were sure about.
 */
export function SubscriptionForm({ shop, ends }: { shop: Shop; ends: string | null }) {
  const t = useTranslations("shops");
  const { formatDate } = useDates();
  const { run } = useRpc();
  const today = todayDhaka();
  const [change, setChange] = useState<Change>("monthly");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const paisa = tryTaka(amount);
  const now = { label: t("endsNow"), value: ends ? formatDate(ends) : t("noEnd") };

  if (shop.paused_at) {
    const credited = Math.max(0, daysBetween(businessDate(new Date(shop.paused_at)), today));
    return (
      <div className="flex flex-col gap-5">
        <Notice tone="warning">{`${t("pausedSince", { date: formatDate(shop.paused_at) })}. ${t("pausedCredit", { days: credited })}`}</Notice>
        <BeforeAfter before={now} after={{ label: t("afterChange"), value: ends ? formatDate(addDaysToDate(ends, credited)) : t("noEnd") }} />
        <Button className="self-end" disabled={busy} onClick={async () => {
          setBusy(true);
          const { data } = await run<{ days_credited: number; expires_at: string | null }>("resume_subscription", { p_shop_id: shop.id });
          if (data) {
            toast.success(data.expires_at
              ? t("resumed", { days: data.days_credited, date: formatDate(data.expires_at) })
              : t("resumedNoExpiry", { days: data.days_credited }));
          }
          setBusy(false);
        }}>{t("resume")}</Button>
      </div>
    );
  }

  const running = ends !== null && ends > today;
  const left = ends ? Math.max(0, daysBetween(today, ends)) : 0;
  const after = change === "pause" ? t("pausedKept", { days: left }) : formatDate(addMonthsToDate(running ? ends : today, change === "yearly" ? 12 : 1));
  const ready = change === "pause" || (paisa !== null && paisa >= 0);

  const save = async () => {
    setBusy(true);
    if (change === "pause") {
      await run("pause_subscription", { p_shop_id: shop.id, p_reason: reason.trim() || null }, { success: t("paused") });
    } else {
      const { data } = await run<{ expires_at: string }>("renew_subscription", { p_shop_id: shop.id, p_plan: change, p_amount_paisa: paisa, p_note: null });
      if (data) toast.success(t("renewed", { date: formatDate(data.expires_at) }));
    }
    setAmount("");
    setReason("");
    setBusy(false);
  };

  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void save(); }}>
      <Segmented type="single" value={change} onValueChange={(v) => v && setChange(v as Change)} aria-label={t("changeSub")} className="w-full">
        <SegmentedItem value="monthly" className="flex-1 px-2!">{t("renew1m")}</SegmentedItem>
        <SegmentedItem value="yearly" className="flex-1 px-2!">{t("renew1y")}</SegmentedItem>
        <SegmentedItem value="pause" className="flex-1 px-2!">{t("pause")}</SegmentedItem>
      </Segmented>
      {change === "pause" ? (
        <Field>
          <FieldLabel htmlFor="pause-reason">{t("pauseReason")}</FieldLabel>
          <Input id="pause-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <FieldDescription>{t("pauseReasonHint")}</FieldDescription>
        </Field>
      ) : (
        <Field className="md:max-w-60">
          <FieldLabel htmlFor="renew-amount">{t("renewAmount")}</FieldLabel>
          <MoneyInput id="renew-amount" value={amount} required onChange={(e) => setAmount(e.target.value)} aria-invalid={(amount !== "" && paisa === null) || undefined} />
        </Field>
      )}
      <BeforeAfter before={now} after={{ label: t("afterChange"), value: after }} />
      <p className="text-sm text-muted-foreground">{change === "pause" ? t("pauseShort") : running ? t("keepDays") : t("keepDaysLate")}</p>
      <SaveButton type="submit" className="self-end" ready={ready} disabled={busy}>
        {change === "pause" ? t("pauseDo") : change === "yearly" ? t("renewDo1y") : t("renewDo1m")}
      </SaveButton>
    </form>
  );
}

/** Puts a wrong end date right. Kept apart from renewing: no money changes hands. */
export function ExpiryForm({ shopId, ends }: { shopId: string; ends: string | null }) {
  const t = useTranslations("shops");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(ends ?? todayDhaka());
  return (
    <>
      <Button variant="outline" className="self-start" onClick={() => { setDate(ends ?? todayDhaka()); setOpen(true); }}>{t("setExpiry")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("setExpiry")}</DialogTitle>
            <DialogDescription>{t("setExpiryBody")}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="set-exp">{t("expiresOn")}</FieldLabel>
            <DateInput id="set-exp" value={date} required onChange={(e) => setDate(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton ready={Boolean(date)} onClick={async () => {
              const { error } = await run("set_shop_expiry", { p_shop_id: shopId, p_expires_on: date }, { success: t("setExpiryDone") });
              if (!error) setOpen(false);
            }}>{tc("save")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
