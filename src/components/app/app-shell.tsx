"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Languages, Lock, LogOut, Menu, MoreHorizontal, ScanBarcode } from "lucide-react";
import { cn } from "@/lib/utils";
import { mobileTabsFor, navFor, type NavGroup, type NavItem } from "@/lib/nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { logout, setLocale } from "@/app/actions/auth";
import { useApp } from "./context";
import { ShopBanner } from "./shop-banner";
import { BrandMark } from "./brand-mark";

/** Scrolling part of the rail. `home` leads it with no heading; `admin` is pinned below. */
const MAIN_GROUPS: NavGroup[] = ["home", "counter", "stock", "deliveries", "buying", "money", "manage"];
const FOOT_GROUPS: NavGroup[] = ["admin"];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The rail tile: icon on top, its label directly underneath. A column of
 * icon-and-text rows reads as a list of words with a decoration in front;
 * stacked, the icon is the thing the eye lands on and the label is there to
 * confirm it. It also halves the rail's width, which the content gets back.
 */
function NavTile({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const Icon = item.icon;
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      title={t(item.key)}
      className={cn(
        // A 1280×800 or 1366×768 laptop has room for every depot link only when the tiles close up a little.
        // The two height ranges must not overlap: both rules set padding, and the CSS does not promise
        // which of two matching ones comes last.
        "flex flex-col items-center gap-1 rounded-xl px-0.5 py-2 text-center text-muted-foreground transition-colors duration-150",
        "[@media(max-height:860px)]:gap-0.5 [@media(min-height:781px)_and_(max-height:860px)]:py-1.5 [@media(max-height:780px)]:py-[3px]",
        "hover:bg-muted hover:text-foreground",
        active && "bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground",
      )}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden strokeWidth={active ? 2.25 : 1.9} />
      <span className={cn("line-clamp-2 w-full text-[10.5px] leading-[13px] font-medium", active && "font-semibold")}>
        {t(item.key)}
      </span>
    </Link>
  );
}

/** The same links as rows, for the phone sheet, where there is room for them. */
function NavLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const Icon = item.icon;
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground",
        active && "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{t(item.key)}</span>
    </Link>
  );
}

/**
 * The rail's groups are told apart by a hairline rather than a heading: at
 * this width a heading would be an abbreviation, and eight of them would cost
 * more vertical room than the links they label. The sheet still names them.
 */
function NavRail({ items, groups }: { items: NavItem[]; groups: NavGroup[] }) {
  const rendered = groups.map((g) => items.filter((i) => i.group === g)).filter((g) => g.length);
  return (
    <nav className="flex flex-col gap-1">
      {rendered.map((groupItems, gi) => (
        <div key={groupItems[0]?.group ?? gi} className="flex flex-col gap-0.5">
          {gi > 0 && <span aria-hidden className="mx-3 mb-1.5 h-px bg-border [@media(min-height:781px)_and_(max-height:860px)]:mb-1 [@media(max-height:780px)]:mb-0.5" />}
          {groupItems.map((item) => (
            <NavTile key={item.href} item={item} />
          ))}
        </div>
      ))}
    </nav>
  );
}

function NavList({ items, groups, onNavigate }: { items: NavItem[]; groups: NavGroup[]; onNavigate?: () => void }) {
  const t = useTranslations("nav");
  return (
    <nav className="flex flex-col gap-4">
      {groups.map((group) => {
        const groupItems = items.filter((i) => i.group === group);
        if (!groupItems.length) return null;
        return (
          <div key={group} className="flex flex-col gap-0.5">
            {/* The overview link is its own answer; a heading above one item is noise. */}
            {group !== "home" && group !== "admin" && <span className="meta-label px-3 pt-2 pb-1">{t(`groups.${group}`)}</span>}
            {groupItems.map((item) => (
              <NavLink key={item.href} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        );
      })}
    </nav>
  );
}

function UserMenu() {
  const ctx = useApp();
  const t = useTranslations("common");
  const tAuth = useTranslations("auth");
  const locale = useLocale();
  const [pending, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 px-2" aria-label={t("signedInAs", { name: ctx.displayName })}>
          <span className="flex size-8 items-center justify-center rounded-full bg-primary-soft font-display text-xs font-bold text-info-text">
            {ctx.displayName.slice(0, 1).toUpperCase()}
          </span>
          <span className="hidden max-w-32 truncate text-sm sm:inline">{ctx.displayName}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex flex-col gap-1">
          <span className="text-sm font-semibold">{ctx.displayName}</span>
          <span className="text-xs font-normal text-muted-foreground">{t(`role.${ctx.role}`)} · {ctx.shop.name}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={pending}
          onSelect={() => start(async () => {
            await setLocale(locale === "en" ? "bn" : "en");
            window.location.reload();
          })}
        >
          <Languages /> {t("language")}: {locale === "en" ? t("bangla") : t("english")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => window.dispatchEvent(new Event("pos:lock"))}>
          <Lock /> {tAuth("lockNow")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => start(() => logout())}>
          <LogOut /> {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const ctx = useApp();
  const t = useTranslations();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const items = navFor(ctx);
  const tabs = mobileTabsFor(ctx);
  // The selling screen has its own sticky charge bar on phones.
  const hideTabs = pathname === "/sell";
  // Not on the selling screen itself: a button that goes where you already are
  // is one more thing to read past at the counter.
  const canSell = items.some((i) => i.key === "sell") && pathname !== "/sell";

  return (
    <div className="min-h-dvh bg-band print:min-h-0 print:bg-white">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-24 flex-col border-r bg-background md:flex print:hidden">
        <div className="flex h-14 shrink-0 items-center justify-center border-b">
          <BrandMark />
        </div>
        <div className="scroll-shadow-y flex-1 overflow-y-auto px-2 py-2 [scrollbar-width:thin]">
          <NavRail items={items} groups={MAIN_GROUPS} />
        </div>
        <div className="border-t px-2 py-2">
          <NavRail items={items} groups={FOOT_GROUPS} />
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col md:pl-24 print:block print:min-h-0 print:pl-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background px-4 md:px-6 print:hidden">
          <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={() => setMoreOpen(true)} aria-label={t("nav.menu")}>
            <Menu />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate font-display text-sm font-bold md:text-[15px]">{ctx.shop.name}</span>
            <Badge variant="info" className="hidden sm:inline-flex">{t(`common.role.${ctx.role}`)}</Badge>
          </div>
          {/* The counter's one job is an action, and an action belongs in the
              bar, not as a second "Sell" above the Sell link in the rail. */}
          {canSell && (
            <Button asChild size="sm" className="hidden md:inline-flex">
              <Link href="/sell"><ScanBarcode aria-hidden /> {t("nav.primary")}</Link>
            </Button>
          )}
          <UserMenu />
        </header>

        <ShopBanner />

        <main className={cn("mx-auto w-full max-w-[1200px] flex-1 px-4 py-4 md:px-6 md:py-6 print:max-w-none print:p-0", hideTabs ? "pb-4" : "pb-24 md:pb-6")}>
          {children}
        </main>
      </div>

      {!hideTabs && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
          <div className="grid grid-cols-5">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex h-16 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[10.5px] font-medium text-muted-foreground", active && "font-semibold text-foreground")}
                >
                  <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150", active && "bg-primary text-primary-foreground")}>
                    <Icon className="size-[18px]" aria-hidden strokeWidth={active ? 2.25 : 1.9} />
                  </span>
                  <span className="max-w-full truncate">{t(`nav.${item.key}`)}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[10.5px] font-medium text-muted-foreground"
            >
              <span className="flex h-7 w-12 items-center justify-center rounded-full"><MoreHorizontal className="size-[18px]" aria-hidden strokeWidth={1.9} /></span>
              <span className="max-w-full truncate">{t("common.more")}</span>
            </button>
          </div>
        </nav>
      )}

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetHeader className="border-b px-4 py-3">
            <SheetTitle className="flex items-center gap-2 font-display">
              <BrandMark /> {t("common.appShort")}
            </SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto px-2 py-3">
            <NavList items={items} groups={[...MAIN_GROUPS, ...FOOT_GROUPS]} onNavigate={() => setMoreOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
