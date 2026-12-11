"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loginAdmin, loginStaff, type LoginState } from "@/app/actions/auth";

function ErrorLine({ state }: { state: LoginState }) {
  const t = useTranslations("auth");
  if (!state?.error) return null;
  return <p role="alert" className="text-sm text-danger-text">{t(state.error)}</p>;
}

export function LoginForms() {
  const t = useTranslations("auth");
  const [staffState, staffAction, staffPending] = useActionState(loginStaff, undefined);
  const [adminState, adminAction, adminPending] = useActionState(loginAdmin, undefined);
  const [pin, setPin] = useState("");

  return (
    <Tabs defaultValue="staff" className="gap-5">
      <TabsList className="w-full">
        <TabsTrigger value="staff">{t("staffTab")}</TabsTrigger>
        <TabsTrigger value="admin">{t("adminTab")}</TabsTrigger>
      </TabsList>

      <TabsContent value="staff">
        <form action={staffAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="shopCode">{t("shopCode")}</Label>
            <Input id="shopCode" name="shopCode" autoCapitalize="none" autoComplete="organization" placeholder={t("shopCodePlaceholder")} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="username">{t("username")}</Label>
            <Input id="username" name="username" autoCapitalize="none" autoComplete="username" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pin">{t("pin")}</Label>
            {/* Full width, so the six boxes line up with the fields above and the button below. */}
            <InputOTP id="pin" name="pin" maxLength={6} inputMode="numeric" pattern="^[0-9]*$" value={pin} onChange={setPin} containerClassName="w-full">
              <InputOTPGroup className="w-full">
                {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="h-11 flex-1 text-lg" />)}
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
        <form action={adminAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">{t("email")}</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">{t("password")}</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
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
