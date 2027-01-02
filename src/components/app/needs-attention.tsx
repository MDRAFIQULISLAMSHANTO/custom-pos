import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight, type Icon } from "@/components/icons";
import { cn } from "@/lib/utils";

/** One kind of work waiting for the reader, with how many there are and where to do it. */
export type Attention = {
  key: string;
  icon: Icon;
  title: string;
  /** The detail that helps to pick what to do first: who, which, how old. */
  body?: string;
  count: number;
  href: string;
  /** Cannot wait: the icon turns red. */
  urgent?: boolean;
};

/** What waits for the reader today. Kinds with nothing waiting are left out. */
export async function NeedsAttention({ items }: { items: Attention[] }) {
  const t = await getTranslations("attention");
  const waiting = items.filter((a) => a.count > 0);
  return (
    <section aria-labelledby="attention-title" className="card-surface p-4 md:px-6 md:py-5">
      <h2 id="attention-title" className="text-section-title">{t("title")}</h2>
      {waiting.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{t("nothing")}</p>
      ) : (
        <ul className="mt-1 divide-y">
          {waiting.map(({ key, icon: Icon, title, body, count, href, urgent }) => (
            <li key={key}>
              <Link href={href} className="flex min-h-14 items-center gap-3 py-2.5 hover:text-primary">
                <Icon className={cn("size-5 shrink-0", urgent && "text-danger")} aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-display text-sm leading-[18px] font-medium">{title}</span>
                  {body && <span className="text-sm leading-[18px] text-muted-foreground">{body}</span>}
                </span>
                <span className="font-display text-base font-medium tabular-nums">{count}</span>
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
