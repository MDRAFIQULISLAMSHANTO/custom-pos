import type { ReactNode } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import type { Paper } from "@/lib/paper";

/**
 * The printable strip of a thermal roll: 72 mm of 80, 48 mm of 58. The page length is
 * the printer's own business (its driver cuts where the text ends), so only the
 * margins are set here.
 */
export function Roll({ paper, className, children }: { paper: Paper; className?: string; children: ReactNode }) {
  return (
    <>
      <style>{`@page { margin: 0; } @media print { html, body { width: ${paper}mm; } }`}</style>
      <div className={cn("mx-auto py-[4mm] font-sans leading-[1.4] wrap-break-word", paper === 58 ? "w-[50mm] px-[1mm] text-[11px]" : "w-[72mm] px-[2mm] text-[12px]", className)}>
        <Image src="/brand/faiyaz-receipt-logo-black.svg" alt="" width={257} height={292} priority className="mx-auto mb-1.5 h-[11mm] w-auto" />
        {children}
      </div>
    </>
  );
}
