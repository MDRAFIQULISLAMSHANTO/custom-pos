import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Lock } from "@/components/icons";
import { Button } from "@/components/ui/button";

/** Where `requireRole` sends someone whose login does not open the page they asked for. */
export default async function NotAllowedPage() {
  const t = await getTranslations("common");
  return (
    <div className="card-surface flex min-h-[420px] flex-col items-center justify-center gap-4 p-6 text-center">
      <Lock className="size-8 text-muted-foreground" aria-hidden />
      <div className="flex flex-col gap-2">
        <h1 className="text-section-title">{t("notAllowedTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("notAllowedBody")}</p>
      </div>
      <Button asChild><Link href="/apps">{t("goToApps")}</Link></Button>
    </div>
  );
}
