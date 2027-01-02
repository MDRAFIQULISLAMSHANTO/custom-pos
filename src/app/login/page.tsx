import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { UserX } from "@/components/icons";
import { BrandMark } from "@/components/app/brand-mark";
import { Notice } from "@/components/app/notice";
import { LanguageToggle } from "@/components/app/user-menu";
import { Button } from "@/components/ui/button";
import { param, type SearchParams } from "@/lib/params";
import { LoginForms } from "./login-forms";

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("auth");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const reason = param(sp, "reason");

  if (reason === "revoked") {
    return (
      <main className="relative flex min-h-dvh items-center justify-center p-4">
        <LanguageToggle className="absolute top-4 right-4 sm:top-6 sm:right-8" />
        <div className="card-surface flex w-full max-w-[440px] flex-col items-center gap-4 p-6 text-center md:p-8">
          <UserX className="size-8 text-muted-foreground" aria-hidden />
          <div className="flex flex-col gap-2">
            <h1 className="text-section-title">{t("endedTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("endedBody")}</p>
          </div>
          <Button asChild><Link href="/login">{t("backToSignIn")}</Link></Button>
        </div>
      </main>
    );
  }

  const asked = param(sp, "as") ?? (await cookies()).get("login_as")?.value;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_44%]">
      <section className="relative flex flex-col items-center justify-center px-4 pt-20 pb-8 sm:px-12">
        <LanguageToggle className="absolute top-4 right-4 sm:top-6 sm:right-8" />
        <div className="flex w-full max-w-[420px] flex-col gap-6">
          <BrandMark className="lg:hidden" />
          <LoginForms first={asked === "staff" ? "staff" : "admin"}>
            {(reason === "signed_out" || reason === "closed") && <Notice tone="neutral">{reason === "closed" ? t("closed") : t("signedOut")}</Notice>}
          </LoginForms>
        </div>
      </section>
      <aside className="hidden place-items-center bg-primary lg:grid">
        <Image src="/brand/faiyaz-logo-horizontal-reverse.svg" alt={tc("appName")} width={347} height={122} unoptimized priority className="h-auto w-[62%] max-w-[420px]" />
      </aside>
    </main>
  );
}
