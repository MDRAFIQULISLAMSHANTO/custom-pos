import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CenteredPage } from "@/components/app/centered-page";
import { Button } from "@/components/ui/button";

/** An address that is no page at all. */
export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <CenteredPage>
      <div className="flex flex-col gap-2">
        <h1 className="text-page-title">{t("notFoundTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("notFoundBody")}</p>
      </div>
      <Button size="lg" asChild><Link href="/">{t("goHome")}</Link></Button>
    </CenteredPage>
  );
}
