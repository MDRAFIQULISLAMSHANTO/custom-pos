"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the print dialog once the page has rendered; a button stays for reprints. */
export function AutoPrint() {
  const t = useTranslations("print");
  useEffect(() => {
    const id = window.setTimeout(() => window.print(), 300);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="fixed right-4 bottom-4 print:hidden">
      <Button onClick={() => window.print()}><Printer /> {t("printNow")}</Button>
    </div>
  );
}
