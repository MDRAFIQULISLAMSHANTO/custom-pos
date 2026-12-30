"use client";

import { Printer } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function PrintButton({ href, label }: { href?: string; label?: string }) {
  const t = useTranslations("common");
  if (href) {
    return (
      <Button variant="outline" asChild>
        <Link href={href} target="_blank"><Printer /> {label ?? t("print")}</Link>
      </Button>
    );
  }
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer /> {label ?? t("printSavePdf")}
    </Button>
  );
}
