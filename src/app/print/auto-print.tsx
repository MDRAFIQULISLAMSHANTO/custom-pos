"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Printer } from "@/components/icons";
import type { Paper } from "@/lib/paper";
import { Button } from "@/components/ui/button";
import { Segmented, SegmentedItem } from "@/components/app/tabs";

/**
 * Opens the print dialog once the page has rendered; a button stays for reprints.
 * On a receipt it also asks which paper the printer takes, once per device.
 */
export function AutoPrint({ paper }: { paper?: Paper }) {
  const t = useTranslations("print");
  const router = useRouter();
  useEffect(() => {
    let id: number | undefined;
    let gone = false;
    // The logo has to be on the page before the page goes to paper.
    void Promise.allSettled([...document.images].map((i) => i.decode())).then(() => {
      if (!gone) id = window.setTimeout(() => window.print(), 300);
    });
    return () => { gone = true; window.clearTimeout(id); };
  }, []);
  const choose = (size: string) => {
    if (!size) return;
    document.cookie = `paper=${size}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  };
  return (
    <div className="fixed right-4 bottom-4 flex items-center gap-2 print:hidden">
      {paper && (
        <Segmented type="single" value={String(paper)} onValueChange={choose} aria-label={t("paper")}>
          {["80", "58"].map((size) => <SegmentedItem key={size} value={size}>{t("mm", { size })}</SegmentedItem>)}
        </Segmented>
      )}
      <Button onClick={() => window.print()}><Printer /> {t("printNow")}</Button>
    </div>
  );
}
