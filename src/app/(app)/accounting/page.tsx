import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BookOpenText, ChevronRight } from "lucide-react";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { navFor } from "@/lib/nav";
import { param, type SearchParams } from "@/lib/params";
import { businessMonth, todayDhaka } from "@/lib/dates";
import { formatBDT } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/page-header";
import { ShopFilter } from "@/components/app/filters";
import { StatCard } from "@/components/app/stat-card";
import { Money } from "@/components/app/money";

type Position = { journal: string; money_in: number; money_out: number; balance: number };
type BookRow = { journal: string; direction: string; amount_paisa: number };

const JOURNALS = ["cash", "bkash", "nagad", "rocket", "bank"] as const;
const OWES = ["ledger", "customers", "suppliers", "shops"] as const;

/**
 * Accounting for people who are not accountants: one card per place money can
 * sit, what came in and went out this month, and links to who owes whom. The
 * words are the shop's, not the ledger's: "money in", never "debit".
 */
export default async function AccountingPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("accounting");
  const tn = await getTranslations("nav");
  const sp = await searchParams;
  const supabase = await db();

  const shops = ctx.role === "depot_admin"
    ? (((await supabase.from("shops").select("id, name, type").order("name")).data ?? []) as { id: string; name: string; type: string }[])
    : [];
  const wanted = param(sp, "shop");
  const shopId = ctx.role === "depot_admin" && wanted && shops.some((s) => s.id === wanted) ? wanted : ctx.shop.id;

  const [{ data: pos }, { data: month }] = await Promise.all([
    supabase.rpc("money_position", { p_shop_id: shopId }),
    supabase.rpc("money_book", { p_shop_id: shopId, p_from: `${businessMonth()}-01`, p_to: todayDhaka() }),
  ]);
  const position = ((pos ?? []) as Position[]).map((p) => ({ ...p, money_in: Number(p.money_in), money_out: Number(p.money_out), balance: Number(p.balance) }));
  const rows = ((month ?? []) as BookRow[]).map((r) => ({ ...r, amount_paisa: Number(r.amount_paisa) }));
  const sum = (dir: string, journal?: string) =>
    rows.filter((r) => r.direction === dir && (!journal || r.journal === journal)).reduce((a, r) => a + r.amount_paisa, 0);
  const monthIn = sum("in");
  const monthOut = sum("out");
  const owes = navFor(ctx).filter((i) => (OWES as readonly string[]).includes(i.key));
  const dayBookHref = shopId === ctx.shop.id ? "/accounting/day-book" : `/accounting/day-book?shop=${shopId}`;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button asChild variant="outline">
            <Link href={dayBookHref}><BookOpenText /> {t("dayBook")}</Link>
          </Button>
        }
      />
      {ctx.role === "depot_admin" && (
        <div className="mb-4">
          <ShopFilter shops={shops} value={shopId} allowAll={false} />
        </div>
      )}

      <div className="flex flex-col gap-4">
        <section aria-labelledby="where" className="card-surface overflow-hidden">
          <header className="border-b px-4 py-3 md:px-5">
            <h2 id="where" className="text-section-title">{t("whereTitle")}</h2>
            <p className="text-page-description">{t("whereHint")}</p>
          </header>
          <ul className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5">
            {JOURNALS.map((j) => {
              const p = position.find((x) => x.journal === j);
              return (
                <li key={j} className="flex flex-col gap-1 px-4 py-3.5 sm:border-b lg:border-r lg:border-b-0 lg:last:border-r-0 md:px-5">
                  <span className="field-label">{t(`journal.${j}`)}</span>
                  <Money paisa={p?.balance ?? 0} className="figure-default" />
                  <span className="text-xs text-muted-foreground">
                    {t("monthInOut", { in: formatBDT(sum("in", j)), out: formatBDT(sum("out", j)) })}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="flow" className="flex flex-col gap-2">
          <h2 id="flow" className="text-section-title">{t("flowTitle")}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard label={t("moneyIn")} value={<Money paisa={monthIn} tone="plain" />} tone="success" />
            <StatCard label={t("moneyOut")} value={<Money paisa={monthOut} tone="plain" />} tone="warning" />
            <StatCard label={t("leftOver")} value={<Money paisa={monthIn - monthOut} />} tone={monthIn - monthOut < 0 ? "danger" : undefined} />
          </div>
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <section aria-labelledby="owes" className="card-surface overflow-hidden">
            <header className="border-b px-4 py-3 md:px-5">
              <h2 id="owes" className="text-section-title">{t("owesTitle")}</h2>
            </header>
            <ul className="divide-y">
              {owes.map((i) => (
                <li key={i.key}>
                  <Link href={i.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted md:px-5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <i.icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-medium">{tn(i.key)}</span>
                      <span className="text-xs text-muted-foreground">{t(`owes.${i.key as (typeof OWES)[number]}`)}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="profit" className="card-surface flex flex-col gap-3 p-4 md:p-5">
            <h2 id="profit" className="text-section-title">{t("profitTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("profitHint")}</p>
            <Button asChild variant="outline" className="self-start">
              <Link href="/reports">{t("profitLink")}</Link>
            </Button>
          </section>
        </div>
      </div>
    </>
  );
}
