import type { ReactNode } from "react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { getDates } from "@/lib/server-dates";

/** A4 document frame: shop header, title, print time (DESIGN.md §9). */
export async function A4({ title, subtitle, party, children, printedLabel }: { title: string; subtitle?: ReactNode; party?: ReactNode; children: ReactNode; printedLabel: string }) {
  const t = await getTranslations("common");
  const { formatDateTime } = await getDates();
  return (
    <>
      <style>{`@page { size: A4 portrait; margin: 15mm; }`}</style>
      <div className="mx-auto max-w-[180mm] p-6 text-[12px] text-black print:p-0">
        <header className="mb-6 flex items-start justify-between gap-4 border-b border-black pb-3">
          <div className="flex items-start gap-3">
            <Image src="/brand/faiyaz-receipt-logo-black.svg" alt="" width={257} height={292} priority className="h-12 w-auto" />
            <div>
              <p className="font-display text-xl font-semibold">{t("businessName")}</p>
              {subtitle}
            </div>
          </div>
          <div className="text-right">
            <p className="font-display text-lg font-bold">{title}</p>
            <p className="text-[11px]">{printedLabel} {formatDateTime(new Date())}</p>
          </div>
        </header>
        {party}
        {children}
      </div>
    </>
  );
}

/**
 * Horizontal rules only. A full grid of boxes reads as a form to be filled in;
 * these are documents to be read, and the columns already line the figures up.
 */
export function A4Table({ head, rows, foot }: { head: ReactNode[]; rows: ReactNode[][]; foot?: ReactNode[] }) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
    <table className="w-full border-collapse text-[11px]">
      <thead>
        <tr className="border-b-[0.75pt] border-black">
          {head.map((h, i) => <th key={i} className="px-2 py-1.5 text-left align-bottom font-semibold">{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b-[0.5pt] border-black/30">
            {r.map((c, j) => <td key={j} className="px-2 py-1 align-top tabular-nums">{c}</td>)}
          </tr>
        ))}
      </tbody>
      {foot && (
        <tfoot>
          <tr className="border-t-[0.75pt] border-black">
            {foot.map((f, i) => <td key={i} className="px-2 py-1.5 font-bold tabular-nums">{f}</td>)}
          </tr>
        </tfoot>
      )}
    </table>
    </div>
  );
}
