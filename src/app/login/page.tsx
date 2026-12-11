import { getTranslations } from "next-intl/server";
import { BrandMark } from "@/components/app/brand-mark";
import { param, type SearchParams } from "@/lib/params";
import { LoginForms } from "./login-forms";

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("auth");
  const sp = await searchParams;
  const reason = param(sp, "reason");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-band p-4">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-3xl bg-background p-6 shadow-float md:p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandMark className="size-12 text-lg" />
          <div className="flex flex-col gap-1">
            <h1 className="text-page-title">{t("title")}</h1>
            <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
          </div>
        </div>
        {reason === "revoked" && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-text">{t("revoked")}</p>}
        {reason === "signed_out" && <p role="status" className="rounded-lg bg-surface px-3 py-2 text-sm text-muted-foreground">{t("signedOut")}</p>}
        <LoginForms />
      </div>
    </main>
  );
}
