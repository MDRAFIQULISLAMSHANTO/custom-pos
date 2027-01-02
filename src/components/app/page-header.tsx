import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "@/components/icons";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  backHref,
  backLabel,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 md:mb-6 md:flex-row md:items-center md:justify-between print:mb-3">
      <div className="flex min-w-0 items-start gap-3">
        {backHref && (
          <Link
            href={backHref}
            aria-label={typeof backLabel === "string" ? backLabel : undefined}
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line-strong transition-colors hover:bg-muted print:hidden"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
        )}
        <div className={cn("flex min-w-0 flex-col gap-1", backHref && "pt-1")}>
          <h1 className="text-page-title wrap-anywhere">{title}</h1>
          {description && <p className="text-page-description">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
    </div>
  );
}
