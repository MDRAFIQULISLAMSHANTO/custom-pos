import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Check, ChevronRight, type Icon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * The ranked "what is wrong today" panel. A dashboard of equal-weight figures
 * makes the reader do the triage; this does it for them, most urgent first,
 * and names the checks that passed so a quiet day reads as quiet rather than
 * as nothing having been looked at.
 */
export type Attention = {
  key: string;
  tone: "danger" | "warning" | "info";
  icon: Icon;
  title: string;
  body: string;
  href: string;
};

const RANK = { danger: 0, warning: 1, info: 2 } as const;

export async function NeedsAttention({ items, passed }: { items: Attention[]; passed: string[] }) {
  const t = await getTranslations("attention");
  const sorted = [...items].sort((a, b) => RANK[a.tone] - RANK[b.tone]);

  return (
    <section className="card-surface flex flex-col overflow-hidden">
      <header className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 md:px-6 md:pt-5">
        <div className="flex flex-col">
          <h2 className="text-section-title">{t("title")}</h2>
          <span className="text-xs text-muted-foreground">{sorted.length ? t("mostUrgent") : t("nothingUrgent")}</span>
        </div>
        {sorted.length > 0 && (
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft font-display text-xs font-medium text-foreground tabular-nums">
            {sorted.length}
          </span>
        )}
      </header>

      {sorted.length > 0 && (
        <ul className="divide-y border-t">
          {sorted.map((a) => {
            const Icon = a.icon;
            return (
              <li key={a.key}>
                <Link href={a.href} className="flex items-start gap-3 px-4 py-3 hover:bg-muted md:px-6">
                  <span
                    className={cn(
                      "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                      a.tone === "danger" && "bg-danger-soft text-danger-text",
                      a.tone === "warning" && "bg-warning-soft text-warning-text",
                      a.tone === "info" && "bg-info-soft text-info-text",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-display text-sm leading-5 font-medium">{a.title}</span>
                    <span className="text-sm leading-5 text-muted-foreground">{a.body}</span>
                  </span>
                  <ChevronRight className="mt-1 size-4 shrink-0 text-subtle-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* Only shown when something actually passed: "all clear" over an empty
          list would be a claim the panel has not earned. */}
      {passed.length > 0 && (
        <footer className="flex flex-col gap-1.5 border-t bg-surface px-4 py-3 md:px-6">
          <span className="meta-label">{t("allClear")}</span>
          {passed.slice(0, 2).map((p) => (
            <span key={p} className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
              {p}
            </span>
          ))}
          {passed.length > 2 && (
            <span className="text-xs text-subtle-foreground">{t("otherChecks", { count: passed.length - 2 })}</span>
          )}
        </footer>
      )}
    </section>
  );
}
