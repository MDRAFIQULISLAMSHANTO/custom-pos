"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Languages, Lock, LogOut, Unfold } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logout, setLocale } from "@/app/actions/auth";
import { useApp } from "./context";

export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]];
  // Segmenter, not [0]: a Bangla letter and its vowel sign are one character to the reader.
  return letters.map((w) => [...new Intl.Segmenter().segment(w ?? "")][0]?.segment ?? "").join("").toUpperCase();
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-medium text-primary-foreground", className)}>
      {initials(name)}
    </span>
  );
}

/** Switches the whole app between English and Bangla; the button is named in the other language. */
export function LanguageToggle({ className }: { className?: string }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const next = locale === "en" ? "bn" : "en";
  return (
    <Button
      type="button"
      variant="ghost"
      lang={next}
      disabled={pending}
      className={cn("px-3", className)}
      onClick={() => start(async () => {
        await setLocale(next);
        // Not a reload: what is typed in an open form stays.
        router.refresh();
      })}
    >
      {/* A long shop name needs the room on a phone, so there the icon stands alone. */}
      <Languages /> <span className="max-sm:sr-only">{next === "bn" ? t("bangla") : t("english")}</span>
    </Button>
  );
}

/** The signed-in person: the card at the foot of the sidebar, or just the avatar in the phone bar. */
export function UserMenu({ compact }: { compact?: boolean }) {
  const ctx = useApp();
  const t = useTranslations("common");
  const tAuth = useTranslations("auth");
  const [, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? (
          <button type="button" className="shrink-0 rounded-full" aria-label={t("signedInAs", { name: ctx.displayName })}>
            <Avatar name={ctx.displayName} />
          </button>
        ) : (
          <button
            type="button"
            className="flex min-h-16 w-full items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-primary-soft"
            aria-label={t("signedInAs", { name: ctx.displayName })}
          >
            <Avatar name={ctx.displayName} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-display text-sm font-medium">{ctx.displayName}</span>
              <span className="truncate text-xs text-muted-foreground">{t(`role.${ctx.role}`)}</span>
            </span>
            <Unfold className="size-5 shrink-0" />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} side={compact ? "bottom" : "top"} className="w-60">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="font-display text-sm font-medium text-foreground">{ctx.displayName}</span>
          <span className="text-xs font-normal text-muted-foreground">{t(`role.${ctx.role}`)} · {ctx.shop.name}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => window.dispatchEvent(new Event("pos:lock"))}>
          <Lock /> {tAuth("lockNow")}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => start(() => logout())}>
          <LogOut /> {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
