import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Lock, PauseCircle, Phone, Store } from "lucide-react";
import { getContext, homePath, isShutOut } from "@/lib/session";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/app/brand-mark";
import { Button } from "@/components/ui/button";
import { logout } from "@/app/actions/auth";

export const dynamic = "force-dynamic";

/**
 * Shown when the shop is shut, for the three different reasons it can be:
 * the subscription ran out `expiry_grace_days` ago, the depot paused it, or
 * the depot closed it for good. It used to say "expired on <date>" to all
 * three, which told two of them something untrue about their own account and
 * sent them chasing a renewal they did not need. A closed shop was the worst
 * of it: its expiry date is usually still in the future, so the screen named
 * a date that had not arrived yet.
 */
export default async function LockedPage() {
  const ctx = await getContext();
  if (ctx.role === "depot_admin" || !isShutOut(ctx.shop.status)) redirect(homePath(ctx));
  const kind = !ctx.shop.isActive ? "closed" : ctx.shop.status === "paused" ? "paused" : "expired";
  const t = await getTranslations();
  const { Icon, tone, title, body } = {
    closed: { Icon: Store, tone: "muted", title: t("auth.closedTitle"), body: t("auth.closedBody") },
    paused: { Icon: PauseCircle, tone: "warning", title: t("auth.pausedTitle"), body: t("auth.pausedBody") },
    expired: {
      Icon: Lock, tone: "danger", title: t("auth.expiredTitle"),
      body: t("auth.expiredBody", { date: ctx.shop.expiresAt ? formatDate(ctx.shop.expiresAt) : "—" }),
    },
  }[kind];
  return (
    <main className="flex min-h-dvh items-center justify-center bg-band p-4">
      <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-3xl bg-background p-6 text-center shadow-float md:p-8">
        <BrandMark className="size-10 text-base" />
        <span
          className={cn(
            "flex size-12 items-center justify-center rounded-full",
            tone === "warning" && "bg-warning-soft text-warning-text",
            tone === "danger" && "bg-danger-soft text-danger-text",
            tone === "muted" && "bg-muted text-muted-foreground",
          )}
        >
          <Icon className="size-6" aria-hidden />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="text-page-title">{title}</h1>
          <p className="text-sm text-muted-foreground">{body}</p>
        </div>
        <p className="flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-medium">
          <Phone className="size-4" aria-hidden />
          {t("auth.expiredContact", { name: ctx.depot.name, phone: ctx.depot.phone ?? "—" })}
        </p>
        <form action={async () => { "use server"; await logout(); }}>
          <Button type="submit" variant="outline">{t("common.signOut")}</Button>
        </form>
      </div>
    </main>
  );
}
