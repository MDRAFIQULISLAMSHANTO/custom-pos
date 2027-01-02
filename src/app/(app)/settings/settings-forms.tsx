"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { KeyRound, Lock } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { changeApprovalPin, changePassword, type SecretResult } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Notice } from "@/components/app/notice";
import { PinField } from "@/components/app/pin-field";
import { SaveButton } from "@/components/app/save-button";

/** One thing about your own account, and the button that changes it. */
function AccountRow({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-muted-foreground [&>svg]:size-5" aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-display text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
      {action}
    </div>
  );
}

const MESSAGE = { wrong: "wrongPassword", locked: "tooManyTries", weak: "passwordFailed", failed: "notSaved", busy: "signInBusy" } as const;

function CurrentPassword({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations("settings");
  return (
    <Field>
      <FieldLabel htmlFor="current-password">{t("currentPassword")}</FieldLabel>
      <Input id="current-password" type="password" autoComplete="current-password" required autoFocus value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function ApprovalPinRow({ isSet }: { isSet: boolean }) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<SecretResult["error"]>();
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setCurrent(""); setPin(""); setError(undefined); };
  const ready = current !== "" && pin.length === 6;
  return (
    <>
      <AccountRow icon={<Lock />} title={t("pinRow")} body={`${t("pinBody")} ${isSet ? "" : t("pinNotSet")}`.trim()}
        action={<Button variant="outline" onClick={() => setOpen(true)}>{isSet ? t("changePin") : t("setPin")}</Button>} />
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{isSet ? t("changePin") : t("setPin")}</DialogTitle>
            <DialogDescription>{t("currentPasswordHint")}</DialogDescription>
          </DialogHeader>
          <form id="pin-form" className="flex flex-col gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (!ready || busy) return;
            setBusy(true);
            const result = await changeApprovalPin(current, pin);
            setBusy(false);
            setError(result.error);
            if (result.error) return setCurrent("");
            toast.success(t("pinSaved"));
            close();
            router.refresh();
          }}>
            {error && <Notice tone="danger">{t(MESSAGE[error])}</Notice>}
            <CurrentPassword value={current} onChange={setCurrent} />
            <div className="flex flex-col gap-2">
              <span className="field-label">{t("newPin")}</span>
              <PinField value={pin} onChange={setPin} label={t("newPin")} />
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={close}>{tc("cancel")}</Button>
            <SaveButton type="submit" form="pin-form" ready={ready} reason={current ? t("pinIncomplete") : undefined} disabled={busy}>{t("savePin")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
    <ul className="divide-y">
      {defs.map((d) => {
        const current = values[d.key];
        return (
          <li key={d.key} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between">
            <span className="text-sm font-medium">{t(`rule.${d.key}` as never)}</span>
            {d.kind === "choice" ? (
              <NativeSelect aria-label={t(`rule.${d.key}` as never)} className="w-full md:w-72" value={String(current)} onChange={(e) => {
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
                <Input name="v" aria-label={t(`rule.${d.key}` as never)} inputMode="decimal" defaultValue={current === null || current === undefined ? "" : String(current)} className="w-full md:w-48" />
                <Button type="submit" variant="outline">{tc("save")}</Button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** An admin changes their own sign-in password (staff use a PIN their admin resets). */
export function PasswordRow() {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<SecretResult["error"]>();
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setCurrent(""); setNext(""); setAgain(""); setError(undefined); };
  const short = next !== "" && next.length < 8;
  const mismatch = again !== "" && next !== again;
  const ready = current !== "" && next.length >= 8 && next === again;
  return (
    <>
      <AccountRow icon={<KeyRound />} title={t("passwordRow")} body={t("passwordBody")}
        action={<Button variant="outline" onClick={() => setOpen(true)}>{t("savePassword")}</Button>} />
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("savePassword")}</DialogTitle>
            <DialogDescription>{t("passwordBody")}</DialogDescription>
          </DialogHeader>
          <form id="password-form" className="flex flex-col gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (!ready || busy) return;
            setBusy(true);
            const result = await changePassword(current, next);
            setBusy(false);
            setError(result.error);
            if (result.error) return setCurrent("");
            toast.success(t("passwordSaved"));
            close();
          }}>
            {error && <Notice tone="danger">{t(MESSAGE[error])}</Notice>}
            <CurrentPassword value={current} onChange={setCurrent} />
            <Field>
              <FieldLabel htmlFor="new-password">{t("newPassword")}</FieldLabel>
              <Input id="new-password" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)}
                aria-invalid={short || undefined} aria-describedby={short ? "password-short" : undefined} />
              {short && <p id="password-short" className="text-sm text-danger-text">{t("passwordShort")}</p>}
            </Field>
            <Field>
              <FieldLabel htmlFor="new-password-again">{t("newPasswordAgain")}</FieldLabel>
              <Input id="new-password-again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)}
                aria-invalid={mismatch || undefined} aria-describedby={mismatch ? "password-mismatch" : undefined} />
              {mismatch && <p id="password-mismatch" className="text-sm text-danger-text">{t("passwordMismatch")}</p>}
            </Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={close}>{tc("cancel")}</Button>
            <SaveButton type="submit" form="password-form" ready={ready} disabled={busy}>{t("savePassword")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
