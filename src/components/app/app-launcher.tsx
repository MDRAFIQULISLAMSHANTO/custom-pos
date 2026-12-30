import Link from "next/link";
import { useTranslations } from "next-intl";
import type { NavGroup, NavItem } from "@/lib/nav";

const GROUP_ORDER: NavGroup[] = ["home", "counter", "stock", "deliveries", "buying", "money", "manage", "admin"];

/**
 * The home screen as a set of apps, Odoo-style: one tile per thing you can do,
 * grouped the way the rail groups them, so a new user finds "Stock" by looking
 * for it rather than by knowing which menu it is under.
 */
export function AppLauncher({ items }: { items: NavItem[] }) {
  const t = useTranslations("nav");
  const groups = GROUP_ORDER.map((g) => ({ g, items: items.filter((i) => i.group === g) })).filter((x) => x.items.length);
  return (
    <nav aria-label={t("apps")} className="flex flex-col gap-8">
      {groups.map(({ g, items: groupItems }) => (
        <section key={g} className="flex flex-col gap-3">
          <h2 className="text-section-title">{t(`groups.${g}`)}</h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] md:gap-4">
            {groupItems.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="card-surface flex h-full min-h-[72px] items-center gap-3 p-4 transition-colors duration-150 hover:border-primary"
                  >
                    <Icon className="size-6 shrink-0" />
                    <span className="min-w-0 font-display text-sm font-medium wrap-break-word md:text-base">{t(item.key)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
