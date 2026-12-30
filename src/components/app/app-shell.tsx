"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Menu, MoreHorizontal, Store } from "@/components/icons";
import { cn } from "@/lib/utils";
import { mobileTabsFor, navFor, sidebarFor, type NavGroup, type NavItem } from "@/lib/nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useApp } from "./context";
import { ShopBanner } from "./shop-banner";
import { BrandMark } from "./brand-mark";
import { LanguageToggle, UserMenu } from "./user-menu";

const GROUPS: NavGroup[] = ["home", "counter", "stock", "deliveries", "buying", "money", "manage", "admin"];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** One row of the sidebar or the phone menu. The current one is a white tab with an olive bar on the edge. */
function NavLink({ item, sub, onNavigate }: { item: NavItem; sub?: boolean; onNavigate?: () => void }) {
  const t = useTranslations("nav");
  const active = isActive(usePathname(), item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex min-h-12 items-center gap-2.5 rounded-lg px-3 font-display text-sm font-medium tracking-[-0.01em] text-muted-foreground transition-colors duration-100 hover:bg-primary-soft hover:text-foreground",
        // A short laptop screen still shows every daily link without scrolling.
        "[@media(max-height:700px)]:min-h-10",
        sub && "pl-[42px]",
        active && "bg-background text-foreground shadow-[0_1px_2px_rgb(10_13_20/0.03)] before:absolute before:-left-5 before:h-8 before:w-1 before:rounded-r before:bg-primary hover:bg-background",
      )}
    >
      {!sub && <Icon className="size-5 shrink-0" />}
      <span className="min-w-0">{t(item.key)}</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const ctx = useApp();
  const t = useTranslations();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const items = navFor(ctx);
  const daily = sidebarFor(ctx);
  const tabs = mobileTabsFor(ctx);
  // A screen opened from Apps shows under Apps, so the sidebar always says where you are.
  const fromApps = daily.some((i) => isActive(pathname, i.href)) ? undefined : items.find((i) => isActive(pathname, i.href));
  // The selling screen has its own charge bar on phones.
  const hideTabs = pathname === "/sell";

  return (
    <div className="min-h-dvh print:min-h-0">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[272px] flex-col border-r bg-sidebar lg:flex print:hidden">
        <div className="mx-5 flex h-[88px] shrink-0 items-center gap-3 border-b border-line-strong">
          <BrandMark />
          <span className="font-display text-xl font-semibold tracking-[-0.01em]">{t("common.appShort")}</span>
        </div>
        <nav aria-label={t("nav.menu")} className="flex flex-1 flex-col gap-1 overflow-y-auto px-5 py-5 [scrollbar-width:thin]">
          {daily.map((item) => (
            <div key={item.href} className="contents">
              <NavLink item={item} />
              {item.key === "apps" && fromApps && <NavLink item={fromApps} sub />}
            </div>
          ))}
        </nav>
        <div className="mx-5 border-t border-line-strong py-2">
          <UserMenu />
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col lg:pl-[272px] print:block print:min-h-0 print:pl-0">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 md:h-[72px] md:px-8 print:hidden">
          <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={() => setMoreOpen(true)} aria-label={t("nav.menu")}>
            <Menu />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Store className="hidden size-5 shrink-0 sm:block" />
            <span className="truncate font-display text-base font-medium tracking-[-0.01em]">{ctx.shop.name}</span>
            <Badge variant="secondary" className="hidden sm:inline-flex">{t(`common.shopType.${ctx.shop.type}`)}</Badge>
          </div>
          <LanguageToggle />
          <div className="lg:hidden"><UserMenu compact /></div>
        </header>

        <ShopBanner />

        <main className={cn("mx-auto w-full max-w-[1280px] flex-1 px-4 py-4 md:px-8 md:py-6 print:max-w-none print:p-0", hideTabs ? "pb-4" : "pb-24 lg:pb-8")}>
          {children}
        </main>
      </div>

      {!hideTabs && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
          <div className="mx-auto grid max-w-lg grid-cols-5">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex h-16 min-w-0 flex-col items-center justify-center gap-1 px-0.5 font-display text-[11px] font-medium text-muted-foreground", active && "text-foreground")}
                >
                  <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150", active && "bg-primary text-primary-foreground")}>
                    <Icon className="size-5" />
                  </span>
                  <span className="max-w-full truncate">{t(`nav.${item.key}`)}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 px-0.5 font-display text-[11px] font-medium text-muted-foreground"
            >
              <span className="flex h-7 w-12 items-center justify-center rounded-full"><MoreHorizontal className="size-5" /></span>
              <span className="max-w-full truncate">{t("common.more")}</span>
            </button>
          </div>
        </nav>
      )}

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="left" className="w-[300px] gap-0 bg-sidebar p-0">
          <SheetHeader className="mx-5 border-b border-line-strong px-0 py-4">
            <SheetTitle className="flex items-center gap-3">
              <BrandMark /> {t("common.appShort")}
            </SheetTitle>
          </SheetHeader>
          <nav className="flex flex-col gap-4 overflow-y-auto px-5 py-4">
            {GROUPS.map((group) => {
              const own = items.filter((i) => i.group === group);
              if (!own.length) return null;
              return (
                <div key={group} className="flex flex-col gap-1">
                  {/* One item under its own heading says the same thing twice. */}
                  {group !== "home" && group !== "admin" && <span className="meta-label px-3 pb-1">{t(`nav.groups.${group}`)}</span>}
                  {own.map((item) => <NavLink key={item.href} item={item} onNavigate={() => setMoreOpen(false)} />)}
                </div>
              );
            })}
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  );
}
