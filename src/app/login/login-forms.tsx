"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { CircleAlert, Lock, Mail, Store, UserRound } from "@/components/icons";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { screenLock } from "@/lib/screen-lock";
import { loginAdmin, loginStaff, type LoginState } from "@/app/actions/auth";

function ErrorLine({ state }: { state: LoginState }) {
  const t = useTranslations("auth");
  if (!state?.error) return null;
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-text">
      <CircleAlert className="size-5 shrink-0" /> {t(state.error)}
    </p>
  );
}

export function LoginForms() {
  const t = useTranslations("auth");
  const [staffState, staffAction, staffPending] = useActionState(loginStaff, undefined);
  const [adminState, adminAction, adminPending] = useActionState(loginAdmin, undefined);
  // React resets a form once its action ends. Held in state, what was typed
  // correctly stays after a refused sign-in; only the secret is typed again.
  const [shopCode, setShopCode] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  // Signing in proves who it is, so a lock left over in this tab is spent.
  useEffect(() => screenLock.set(false), []);

  return (
    <Tabs defaultValue="staff" className="gap-6">
      <TabsList className="w-full">
        <TabsTrigger value="staff">{t("staffTab")}</TabsTrigger>
        <TabsTrigger value="admin">{t("adminTab")}</TabsTrigger>
      </TabsList>

      <TabsContent value="staff">
        <form action={staffAction} onReset={() => setPin("")} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="shopCode">{t("shopCode")}</Label>
            <InputGroup className="h-12">
              <InputGroupAddon><Store /></InputGroupAddon>
              <InputGroupInput id="shopCode" name="shopCode" value={shopCode} onChange={(e) => setShopCode(e.target.value)} autoCapitalize="none" autoComplete="organization" placeholder={t("shopCodePlaceholder")} required />
            </InputGroup>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="username">{t("username")}</Label>
            <InputGroup className="h-12">
              <InputGroupAddon><UserRound /></InputGroupAddon>
              <InputGroupInput id="username" name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" required />
            </InputGroup>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pin">{t("pin")}</Label>
            {/* Full width, so the six boxes line up with the fields above and the button below. */}
            <InputOTP id="pin" name="pin" maxLength={6} inputMode="numeric" pattern="^[0-9]*$" value={pin} onChange={setPin} containerClassName="w-full">
              <InputOTPGroup className="w-full">
                {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="flex-1" />)}
              </InputOTPGroup>
            </InputOTP>
          </div>
          <ErrorLine state={staffState} />
          <Button type="submit" size="lg" disabled={staffPending || pin.length !== 6}>
            {staffPending ? t("signingIn") : t("signIn")}
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="admin">
        <form action={adminAction} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">{t("email")}</Label>
            <InputGroup className="h-12">
              <InputGroupAddon><Mail /></InputGroupAddon>
              <InputGroupInput id="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required />
            </InputGroup>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">{t("password")}</Label>
            <InputGroup className="h-12">
              <InputGroupAddon><Lock /></InputGroupAddon>
              <InputGroupInput id="password" name="password" type="password" autoComplete="current-password" required />
            </InputGroup>
          </div>
          <ErrorLine state={adminState} />
          <Button type="submit" size="lg" disabled={adminPending}>
            {adminPending ? t("signingIn") : t("signIn")}
          </Button>
        </form>
      </TabsContent>
    </Tabs>
  );
}
