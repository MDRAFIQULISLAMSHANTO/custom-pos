import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "@/components/icons";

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
      <div className="flex min-w-0 flex-col gap-1">
        {backHref && (
          <Link
            href={backHref}
            className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded-full py-1 pr-3 pl-1.5 font-display text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground print:hidden"
          >
            <ChevronLeft className="size-4" aria-hidden /> {backLabel}
          </Link>
        )}
        <h1 className="text-page-title">{title}</h1>
        {description && <p className="text-page-description">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
    </div>
  );
}
