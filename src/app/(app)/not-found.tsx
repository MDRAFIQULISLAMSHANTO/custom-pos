import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Search } from "@/components/icons";
import { Button } from "@/components/ui/button";

/** A record that is not there: the menu stays, so there is a way on. */
export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <div className="card-surface flex min-h-[420px] flex-col items-center justify-center gap-4 p-6 text-center">
      <Search className="size-8 text-muted-foreground" aria-hidden />
      <div className="flex flex-col gap-2">
        <h1 className="text-section-title">{t("notFoundTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("notFoundBody")}</p>
      </div>
      <Button asChild><Link href="/">{t("goHome")}</Link></Button>
    </div>
  );
}
