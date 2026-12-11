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
    <nav aria-label={t("apps")} className="flex flex-col gap-5">
      {groups.map(({ g, items: groupItems }) => (
        <section key={g} className="flex flex-col gap-2">
          <h2 className="meta-label">{t(`groups.${g}`)}</h2>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {groupItems.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex flex-col items-center gap-2 rounded-xl px-1 py-3 text-center transition-colors duration-150 hover:bg-muted"
                  >
                    <span className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                      <Icon className="size-6" aria-hidden strokeWidth={1.9} />
                    </span>
                    <span className="line-clamp-2 text-[13px] leading-4 font-medium">{t(item.key)}</span>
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
