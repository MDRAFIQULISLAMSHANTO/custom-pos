"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { KeyRound, Plus, UserCheck, UserX } from "@/components/icons";
import type { Role } from "@/lib/types";
import { createUser, resetSecret, setUserActive } from "@/app/actions/users";
import { useErrorMessage } from "@/hooks/use-rpc";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useApp } from "./context";

export type UserRow = { user_id: string; display_name: string; username: string; role: Role; is_active: boolean };

export function UsersPanel({ shopId, shopCode, users, roles }: { shopId: string; shopCode: string; users: UserRow[]; roles: Role[] }) {
  const t = useTranslations("users");
  const tc = useTranslations("common");
  const ctx = useApp();
  const router = useRouter();
  const message = useErrorMessage();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ role: roles[roles.length - 1] as Role, displayName: "", username: "", email: "", secret: "" });
  const [reset, setReset] = useState<UserRow | null>(null);
  const [newSecret, setNewSecret] = useState("");
  const isStaff = form.role === "staff";

  const handle = (result: { error?: Parameters<typeof message>[0]["code"] }, success: string) => {
    if (result.error) toast.error(message({ code: result.error, params: {}, raw: result.error }));
    else {
      toast.success(success);
      router.refresh();
    }
    return !result.error;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setOpen(true)}><Plus /> {t("add")}</Button>
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-background">
        {users.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">{t("empty")}</li>}
        {users.map((u) => (
          <li key={u.user_id} className="flex flex-col gap-2 px-4 py-3 md:px-6 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-sm font-medium">
                {u.display_name}
                <Badge variant="info">{tc(`role.${u.role}`)}</Badge>
                {!u.is_active && <Badge variant="danger">{t("revoked")}</Badge>}
                {u.user_id === ctx.userId && <Badge variant="muted">{t("you")}</Badge>}
              </span>
              <span className="font-mono text-xs text-muted-foreground">{t("signIn", { login: u.role === "staff" ? `${shopCode} / ${u.username}` : u.username })}</span>
            </div>
            {u.user_id !== ctx.userId && (
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => { setReset(u); setNewSecret(""); }}>
                  <KeyRound /> {u.role === "staff" ? t("resetPin") : t("resetPassword")}
                </Button>
                {u.is_active ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild><Button size="sm" variant="outline"><UserX /> {t("revoke")}</Button></AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{t("revokeTitle", { name: u.display_name })}</AlertDialogTitle>
                        <AlertDialogDescription>{t("revokeBody")}</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
                        <AlertDialogAction onClick={() => start(async () => { handle(await setUserActive(u.user_id, false), t("revoked")); })}>{t("revoke")}</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : (
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => { handle(await setUserActive(u.user_id, true), t("reactivated")); })}>
                    <UserCheck /> {t("reactivate")}
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("addTitle")}</DialogTitle></DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const ok = handle(await createUser({ shopId, ...form, email: isStaff ? undefined : form.email }), t("created"));
                if (ok) {
                  setOpen(false);
                  setForm((f) => ({ ...f, displayName: "", username: "", email: "", secret: "" }));
                }
              });
            }}
          >
            <Field>
              <FieldLabel htmlFor="u-role">{t("role")}</FieldLabel>
              <NativeSelect id="u-role" value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as Role, secret: "" }))}>
                {roles.map((r) => <NativeSelectOption key={r} value={r}>{tc(`role.${r}`)}</NativeSelectOption>)}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="u-name">{t("displayName")}</FieldLabel>
              <Input id="u-name" value={form.displayName} onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="u-username">{t("username")}</FieldLabel>
              <Input id="u-username" value={form.username} autoCapitalize="none" onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "") }))} required />
              <FieldDescription>{t("usernameHint", { code: shopCode })}</FieldDescription>
            </Field>
            {!isStaff && (
              <Field>
                <FieldLabel htmlFor="u-email">{t("email")}</FieldLabel>
                <Input id="u-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="u-secret">{isStaff ? t("pin") : t("password")}</FieldLabel>
              <Input
                id="u-secret"
                type="password"
                inputMode={isStaff ? "numeric" : undefined}
                maxLength={isStaff ? 6 : undefined}
                value={form.secret}
                onChange={(e) => setForm((f) => ({ ...f, secret: isStaff ? e.target.value.replace(/\D/g, "") : e.target.value }))}
                required
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
              <Button type="submit" disabled={pending || (isStaff ? form.secret.length !== 6 : form.secret.length < 8)}>{pending ? tc("saving") : tc("save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reset)} onOpenChange={(o) => !o && setReset(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{t("resetTitle", { name: reset?.display_name ?? "" })}</DialogTitle></DialogHeader>
          <Input
            type="password"
            inputMode={reset?.role === "staff" ? "numeric" : undefined}
            maxLength={reset?.role === "staff" ? 6 : undefined}
            value={newSecret}
            onChange={(e) => setNewSecret(reset?.role === "staff" ? e.target.value.replace(/\D/g, "") : e.target.value)}
            aria-label={reset?.role === "staff" ? t("pin") : t("password")}
            placeholder={reset?.role === "staff" ? t("pin") : t("password")}
          />
          <DialogFooter>
            <Button
              disabled={pending || !reset || (reset.role === "staff" ? newSecret.length !== 6 : newSecret.length < 8)}
              onClick={() => start(async () => { if (reset && handle(await resetSecret(reset.user_id, newSecret), t("resetDone"))) setReset(null); })}
            >
              {tc("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
