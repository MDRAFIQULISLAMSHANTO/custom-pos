"use client";

import { useActionState, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Lock, Mail, Store, UserRound } from "@/components/icons";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Notice } from "@/components/app/notice";
import { SaveButton } from "@/components/app/save-button";
import { loginAdmin, loginStaff } from "@/app/actions/auth";

export function LoginForms({ first, children }: { first: "admin" | "staff"; children?: ReactNode }) {
  const t = useTranslations("auth");
  const [tab, setTab] = useState(first);
  const [staffState, staffAction, staffPending] = useActionState(loginStaff, undefined);
  const [adminState, adminAction, adminPending] = useActionState(loginAdmin, undefined);
  // React resets a form once its action ends. Held in state, what was typed
  // correctly stays after a refused sign-in; only the secret is typed again.
  const [shopCode, setShopCode] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="figure-hero">{tab === "admin" ? t("title") : t("staffTitle")}</h1>
        <p className="text-base text-muted-foreground">{tab === "admin" ? t("subtitle") : t("staffSubtitle")}</p>
      </div>
      {children}
      <Tabs
        value={tab}
        onValueChange={(v) => {
          const next = v === "staff" ? "staff" : "admin";
          setTab(next);
          // In the address, so another language, a refresh or a bookmark opens the same form.
          window.history.replaceState(null, "", `/login?as=${next}`);
        }}
        className="no-marks gap-6"
      >
        <TabsList className="w-full">
          <TabsTrigger value="admin">{t("adminTab")}</TabsTrigger>
          <TabsTrigger value="staff">{t("staffTab")}</TabsTrigger>
        </TabsList>

        <TabsContent value="admin">
          <form action={adminAction} className="flex flex-col gap-5">
            {adminState?.error && <Notice tone="danger">{t(adminState.error)}</Notice>}
            <Field>
              <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
              <InputGroup className="h-12">
                <InputGroupAddon><Mail /></InputGroupAddon>
                <InputGroupInput id="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required />
              </InputGroup>
            </Field>
            <Field>
              <FieldLabel htmlFor="password">{t("password")}</FieldLabel>
              <InputGroup className="h-12">
                <InputGroupAddon><Lock /></InputGroupAddon>
                <InputGroupInput id="password" name="password" type="password" autoComplete="current-password" required />
              </InputGroup>
            </Field>
            <Button type="submit" size="lg" disabled={adminPending}>{adminPending ? t("signingIn") : t("signIn")}</Button>
          </form>
        </TabsContent>

        <TabsContent value="staff">
          <form action={staffAction} onReset={() => setPin("")} className="flex flex-col gap-5">
            {staffState?.error && <Notice tone="danger">{t(staffState.error === "failed" ? "failedStaff" : staffState.error)}</Notice>}
            <Field>
              <FieldLabel htmlFor="shopCode">{t("shopCode")}</FieldLabel>
              <InputGroup className="h-12">
                <InputGroupAddon><Store /></InputGroupAddon>
                <InputGroupInput id="shopCode" name="shopCode" value={shopCode} onChange={(e) => setShopCode(e.target.value)} autoCapitalize="none" autoComplete="organization" placeholder={t("shopCodePlaceholder")} required />
              </InputGroup>
            </Field>
            <Field>
              <FieldLabel htmlFor="username">{t("username")}</FieldLabel>
              <InputGroup className="h-12">
                <InputGroupAddon><UserRound /></InputGroupAddon>
                <InputGroupInput id="username" name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" required />
              </InputGroup>
            </Field>
            <div className="flex flex-col gap-2">
              <Label htmlFor="pin">{t("sixPin")}</Label>
              {/* Full width, so the six boxes line up with the fields above and the button below. */}
              <InputOTP id="pin" name="pin" maxLength={6} inputMode="numeric" pattern="^[0-9]*$" value={pin} onChange={setPin} containerClassName="w-full">
                <InputOTPGroup className="w-full">
                  {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="flex-1" />)}
                </InputOTPGroup>
              </InputOTP>
            </div>
            <SaveButton type="submit" size="lg" ready={Boolean(shopCode && username) && pin.length === 6} reason={shopCode && username ? t("pinIncomplete") : undefined} disabled={staffPending}>
              {staffPending ? t("signingIn") : t("signIn")}
            </SaveButton>
          </form>
        </TabsContent>
      </Tabs>
    </>
  );
}
