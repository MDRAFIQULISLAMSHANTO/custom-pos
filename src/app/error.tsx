"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { RotateCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/app/brand-mark";

/**
 * What a page that could not load shows. Most often the shop's connection
 * dropped while the page asked who is signed in; trying again is the fix, and
 * nothing already saved is at risk.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("common");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-band p-4">
      <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-3xl bg-background p-6 text-center shadow-float md:p-8">
        <BrandMark className="size-10 text-base" />
        <span className="flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning-text">
          <WifiOff className="size-6" aria-hidden />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="text-page-title">{t("offlineTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("offlineBody")}</p>
        </div>
        <Button size="lg" onClick={() => retry()}>
          <RotateCw /> {t("tryAgain")}
        </Button>
      </div>
    </main>
  );
}
