import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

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
    <div className="mb-4 flex flex-col gap-3 md:mb-5 md:flex-row md:items-center md:justify-between print:mb-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        {backHref && (
          <Link
            href={backHref}
            className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded-full py-0.5 pr-2 pl-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground print:hidden"
          >
            <ChevronLeft className="size-3.5" aria-hidden /> {backLabel}
          </Link>
        )}
        <h1 className="text-page-title">{title}</h1>
        {description && <p className="text-page-description">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
    </div>
  );
}
