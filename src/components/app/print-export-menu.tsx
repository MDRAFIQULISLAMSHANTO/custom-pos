"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown, Download, Printer, Tags, Upload } from "@/components/icons";
import { toast } from "sonner";
import { toCsv, type CsvCell } from "@/lib/csv";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ICONS = { labels: Tags, import: Upload };

/** Print or download the list as it is filtered now, plus the list's own paper jobs. */
export function PrintExportMenu({ filename, rows, links = [] }: {
  filename: string;
  /** The header row first. */
  rows: CsvCell[][];
  links?: { href: string; label: string; icon: keyof typeof ICONS }[];
}) {
  const t = useTranslations("common");
  const count = rows.length - 1;
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast.success(t("exported", { count }));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline"><Printer /> {t("printExport")} <ChevronDown className="hidden sm:block" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {/* The menu has to be gone before the print window takes its picture. */}
        <DropdownMenuItem disabled={!count} onSelect={() => setTimeout(() => window.print(), 250)} className="min-h-10">
          <Printer /> {t("printList")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!count} onSelect={download} className="min-h-10">
          <Download /> {t("exportCsv")}
        </DropdownMenuItem>
        {links.length > 0 && <DropdownMenuSeparator />}
        {links.map((l) => {
          const Icon = ICONS[l.icon];
          return (
            <DropdownMenuItem key={l.href} asChild className="min-h-10">
              <Link href={l.href}><Icon /> {l.label}</Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
