"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRpc } from "@/hooks/use-rpc";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

export function ApprovalPinForm() {
  const t = useTranslations("settings");
  const { run } = useRpc();
  const [pin, setPin] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <InputOTP maxLength={6} inputMode="numeric" pattern="^[0-9]*$" value={pin} onChange={setPin} aria-label={t("pinTitle")}>
        <InputOTPGroup>{[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="h-11 w-10 text-lg sm:w-11" />)}</InputOTPGroup>
      </InputOTP>
      <Button disabled={pin.length !== 6} onClick={async () => {
        const { error } = await run("set_approval_pin", { p_pin: pin }, { success: t("pinSaved") });
        if (!error) setPin("");
      }}>{t("savePin")}</Button>
    </div>
  );
}

type Def = { key: string; kind: "number" | "choice"; options?: string[] };

export function GlobalRules({ defs, values }: { defs: Def[]; values: Record<string, unknown> }) {
  const t = useTranslations("settings");
  const ts = useTranslations("shops");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const label = (v: string) => (ts.has(`ruleValue.${v}` as never) ? ts(`ruleValue.${v}` as never) : t.has(v as never) ? t(v as never) : v);
  return (
    <ul className="divide-y overflow-hidden rounded-xl border">
      {defs.map((d) => {
        const current = values[d.key];
        return (
          <li key={d.key} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
            <span className="text-sm font-medium">{t(`rule.${d.key}` as never)}</span>
            {d.kind === "choice" ? (
              <NativeSelect className="w-64" value={String(current)} onChange={(e) => {
                const raw = e.target.value;
                void run("set_business_rule", { p_key: d.key, p_shop_id: null, p_value: raw === "true" ? true : raw === "false" ? false : raw }, { success: ts("ruleSaved") });
              }}>
                {d.options?.map((o) => <NativeSelectOption key={o} value={o}>{label(o)}</NativeSelectOption>)}
              </NativeSelect>
            ) : (
              <form className="flex items-center gap-2" onSubmit={(e) => {
                e.preventDefault();
                const raw = String(new FormData(e.currentTarget).get("v") ?? "").trim();
                if (raw !== "" && !/^\d+(\.\d+)?$/.test(raw)) return;
                void run("set_business_rule", { p_key: d.key, p_shop_id: null, p_value: raw === "" ? null : Number(raw) }, { success: ts("ruleSaved") });
              }}>
                <Input name="v" inputMode="decimal" defaultValue={current === null || current === undefined ? "" : String(current)} className="w-40" />
                <Button type="submit" variant="outline" size="sm">{tc("save")}</Button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** An admin changes their own sign-in password (staff use a PIN their admin resets). */
export function PasswordForm() {
  const t = useTranslations("settings");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);
  const mismatch = again.length > 0 && next !== again;
  return (
    <form
      className="flex max-w-sm flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const auth = supabaseBrowser().auth;
        const { error } = await auth.updateUser({ password: next });
        if (error) {
          setSaving(false);
          toast.error(t("passwordFailed"));
          return;
        }
        // Anyone signed in elsewhere with the old password is signed out.
        await auth.signOut({ scope: "others" });
        setSaving(false);
        toast.success(t("passwordSaved"));
        setNext("");
        setAgain("");
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-password">{t("newPassword")}</Label>
        <Input id="new-password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-password-again">{t("newPasswordAgain")}</Label>
        <Input id="new-password-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)}
          aria-invalid={mismatch || undefined} aria-describedby={mismatch ? "password-mismatch" : undefined} />
        {mismatch && <p id="password-mismatch" className="text-sm text-danger-text">{t("passwordMismatch")}</p>}
      </div>
      <Button type="submit" className="self-start" disabled={saving || next.length < 8 || next !== again}>{t("savePassword")}</Button>
    </form>
  );
}
