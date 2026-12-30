import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { BrandMark } from "@/components/app/brand-mark";
import { LanguageToggle } from "@/components/app/user-menu";
import { param, type SearchParams } from "@/lib/params";
import { LoginForms } from "./login-forms";

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("auth");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const reason = param(sp, "reason");
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_44%]">
      <section className="relative flex flex-col items-center justify-center px-4 pt-20 pb-8 sm:px-12">
        <LanguageToggle className="absolute top-4 right-4 sm:top-6 sm:right-8" />
        <div className="flex w-full max-w-[420px] flex-col gap-6">
          <BrandMark className="lg:hidden" />
          <div className="flex flex-col gap-2">
            <h1 className="figure-hero">{t("title")}</h1>
            <p className="text-base text-muted-foreground">{t("subtitle")}</p>
          </div>
          {reason === "revoked" && <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-text">{t("revoked")}</p>}
          {reason === "signed_out" && <p role="status" className="rounded-lg border bg-surface px-4 py-3 text-sm text-muted-foreground">{t("signedOut")}</p>}
          <LoginForms />
        </div>
      </section>
      <aside className="hidden place-items-center bg-primary lg:grid">
        <Image src="/brand/faiyaz-logo-horizontal-reverse.svg" alt={tc("appName")} width={347} height={122} unoptimized priority className="h-auto w-[62%] max-w-[420px]" />
      </aside>
    </main>
  );
}
