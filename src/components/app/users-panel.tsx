"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Lock, Mail, Plus, UserRound } from "@/components/icons";
import type { Role } from "@/lib/types";
import { createUser, resetSecret, setUserActive } from "@/app/actions/users";
import { useErrorMessage } from "@/hooks/use-rpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Section } from "./card-section";
import { useApp } from "./context";
import { PinField } from "./pin-field";
import { SaveButton } from "./save-button";
import { Segmented, SegmentedItem } from "./tabs";

export type UserRow = { user_id: string; display_name: string; username: string; role: Role; is_active: boolean; signsInWith: string };

const EMPTY = { displayName: "", username: "", email: "", secret: "" };
const PASSWORD_MIN = 8;
const secretReady = (role: Role, secret: string) => (role === "staff" ? secret.length === 6 : secret.length >= PASSWORD_MIN);

export function UsersPanel({ shopId, shopName, shopCode, users, roles }: {
  shopId: string; shopName: string; shopCode: string; users: UserRow[]; roles: Role[];
}) {
  const t = useTranslations("users");
  const tc = useTranslations("common");
  const ctx = useApp();
  const router = useRouter();
  const message = useErrorMessage();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<Role>(roles.at(-1)!);
  const [form, setForm] = useState(EMPTY);
  const [reset, setReset] = useState<UserRow | null>(null);
  const [newSecret, setNewSecret] = useState("");
  const [revoke, setRevoke] = useState<UserRow | null>(null);
  const isStaff = role === "staff";
  const ready = Boolean(form.displayName.trim() && form.username.length >= 2) && (isStaff || /^\S+@\S+\.\S+$/.test(form.email)) && secretReady(role, form.secret);
  const resetReady = Boolean(reset && secretReady(reset.role, newSecret));

  const handle = (result: { error?: Parameters<typeof message>[0]["code"] }, success: string) => {
    if (result.error) toast.error(message({ code: result.error, params: {}, raw: result.error }));
    else {
      toast.success(success);
      router.refresh();
    }
    return !result.error;
  };

  const create = () => start(async () => {
    const ok = handle(await createUser({ shopId, role, ...form, email: isStaff ? undefined : form.email }), t("created"));
    if (ok) setOpen(false);
  });
  const actions = (u: UserRow) => (u.user_id === ctx.userId ? null : (
    <>
      <button type="button" className="text-action" onClick={() => { setReset(u); setNewSecret(""); }}>
        {u.role === "staff" ? t("resetPin") : t("resetPassword")}
      </button>
      {u.is_active
        ? <button type="button" className="text-action" onClick={() => setRevoke(u)}>{t("revoke")}</button>
        : <button type="button" className="text-action" disabled={pending} onClick={() => start(async () => { handle(await setUserActive(u.user_id, true), t("reactivated")); })}>{t("reactivate")}</button>}
    </>
  ));
  const state = (u: UserRow) => <Badge variant={u.is_active ? "success" : "muted"}>{u.is_active ? t("active") : t("revoked")}</Badge>;
  const name = (u: UserRow) => <>{u.display_name}{u.user_id === ctx.userId && <span className="text-muted-foreground"> ({t("you")})</span>}</>;

  return (
    <>
      <Section
        title={t("people")}
        actions={<Button onClick={() => { setForm(EMPTY); setRole(roles.at(-1)!); setOpen(true); }}><Plus /> {t("add")}</Button>}
        bodyClassName="p-0"
      >
        <p className="-mt-2 px-4 pb-3 text-sm text-muted-foreground md:px-6">{t("panelHint")}</p>
        {users.length === 0 ? <p className="px-4 pb-6 text-sm text-muted-foreground md:px-6">{tc("noMatch")}</p> : (
          <>
            <ul className="divide-y border-t md:hidden">
              {users.map((u) => (
                <li key={u.user_id} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-display text-sm font-medium wrap-anywhere">{name(u)}</span>
                      <span className="text-xs text-muted-foreground wrap-anywhere">{tc(`role.${u.role}`)} · {u.signsInWith}</span>
                    </span>
                    {state(u)}
                  </div>
                  <div className="flex flex-wrap gap-x-4">{actions(u)}</div>
                </li>
              ))}
            </ul>
            <div className="list-table keeps-badges hidden overflow-x-auto px-6 pb-4 md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {[t("displayName"), t("role"), t("signsInWith"), tc("status"), ""].map((h, i) => (
                      <th key={i} className="bg-surface px-3 py-3 text-left font-display leading-[18px] font-medium whitespace-nowrap text-muted-foreground first:rounded-l-lg first:pl-4 last:rounded-r-lg last:pr-4">{h || <span className="sr-only">{tc("actions")}</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {users.map((u) => (
                    <tr key={u.user_id}>
                      <td className="h-13 px-4 font-display font-medium">{name(u)}</td>
                      <td className="px-3 whitespace-nowrap">{tc(`role.${u.role}`)}</td>
                      <td className="px-3 font-display font-medium">{u.signsInWith}</td>
                      <td className="px-3">{state(u)}</td>
                      <td className="px-4"><span className="flex justify-end gap-4 whitespace-nowrap">{actions(u)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Section>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <form className="contents" onSubmit={(e) => { e.preventDefault(); if (ready && !pending) create(); }}>
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription>{shopName}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-5">
              {roles.length > 1 && (
                <Segmented type="single" value={role} onValueChange={(v) => { if (v) { setRole(v as Role); setForm((f) => ({ ...f, secret: "" })); } }} aria-label={t("role")} className="w-full">
                  {[...roles].reverse().map((r) => <SegmentedItem key={r} value={r} className="flex-1">{tc(`role.${r}`)}</SegmentedItem>)}
                </Segmented>
              )}
              <Field>
                <FieldLabel htmlFor="u-name">{t("fullName")}</FieldLabel>
                <InputGroup>
                  <InputGroupAddon><UserRound /></InputGroupAddon>
                  <InputGroupInput id="u-name" value={form.displayName} maxLength={60} onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} required />
                </InputGroup>
              </Field>
              <Field>
                <FieldLabel htmlFor="u-username">{t("username")}</FieldLabel>
                <InputGroup>
                  <InputGroupAddon><UserRound /></InputGroupAddon>
                  <InputGroupInput id="u-username" value={form.username} autoCapitalize="none" autoComplete="off" minLength={2} maxLength={30}
                    onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "") }))} required />
                </InputGroup>
                {isStaff && <FieldDescription>{t("usernameHint", { code: shopCode })}</FieldDescription>}
              </Field>
              {!isStaff && (
                <Field>
                  <FieldLabel htmlFor="u-email">{t("email")}</FieldLabel>
                  <InputGroup>
                    <InputGroupAddon><Mail /></InputGroupAddon>
                    <InputGroupInput id="u-email" type="email" value={form.email} autoComplete="off" onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
                  </InputGroup>
                </Field>
              )}
              <SecretField role={role} id="u-secret" value={form.secret} onChange={(secret) => setForm((f) => ({ ...f, secret }))} label={isStaff ? t("pin") : t("password")} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
              <SaveButton type="submit" ready={ready} reason={isStaff && form.displayName && form.username && form.secret.length < 6 ? t("pinShort") : undefined} disabled={pending}>
                {pending ? tc("saving") : t("saveLogin")}
              </SaveButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reset)} onOpenChange={(o) => !o && setReset(null)}>
        <DialogContent className="sm:max-w-md">
          {reset && (
            <form className="contents" onSubmit={(e) => {
              e.preventDefault();
              if (resetReady && !pending) start(async () => { if (handle(await resetSecret(reset.user_id, newSecret), t("resetDone"))) setReset(null); });
            }}>
              <DialogHeader>
                <DialogTitle>{t("resetTitle")}</DialogTitle>
                <DialogDescription>{`${reset.display_name}, ${shopName}`}</DialogDescription>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">{t(reset.role === "staff" ? "resetBodyPin" : "resetBodyPassword", { name: reset.display_name })}</p>
              <SecretField role={reset.role} id="u-reset" value={newSecret} onChange={setNewSecret} label={reset.role === "staff" ? t("newPin") : t("newPassword")} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setReset(null)}>{tc("cancel")}</Button>
                <SaveButton type="submit" ready={resetReady} reason={reset.role === "staff" ? t("pinShort") : undefined} disabled={pending}>{t("reset")}</SaveButton>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(revoke)} onOpenChange={(o) => !o && setRevoke(null)}>
        <DialogContent className="sm:max-w-md">
          {revoke && (
            <>
              <DialogHeader>
                <DialogTitle>{t("revokeTitle")}</DialogTitle>
                <DialogDescription>{`${revoke.display_name}, ${shopName}`}</DialogDescription>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">{t("revokeBody", { name: revoke.display_name })}</p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setRevoke(null)}>{t("keepAccess")}</Button>
                <Button variant="destructive" disabled={pending}
                  onClick={() => start(async () => { if (handle(await setUserActive(revoke.user_id, false), t("revoked"))) setRevoke(null); })}>
                  {t("revokeAccess")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A counter login has six PIN boxes, an admin a password. */
function SecretField({ role, id, value, onChange, label }: { role: Role; id: string; value: string; onChange: (v: string) => void; label: string }) {
  if (role === "staff") {
    return (
      <div className="flex flex-col gap-2">
        <span className="font-display text-sm font-medium">{label}</span>
        <PinField value={value} onChange={onChange} label={label} />
      </div>
    );
  }
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup>
        <InputGroupAddon><Lock /></InputGroupAddon>
        <InputGroupInput id={id} type="password" autoComplete="new-password" minLength={PASSWORD_MIN} value={value} onChange={(e) => onChange(e.target.value)} required />
      </InputGroup>
    </Field>
  );
}
