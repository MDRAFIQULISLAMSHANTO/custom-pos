import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { getBalances, getProducts, getRule, getShops } from "@/lib/data";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { ShopFilter, TabFilter } from "@/components/app/filters";
import { StatusBadge } from "@/components/app/status-badge";
import { Toolbar } from "@/components/app/card-section";
import { PrintButton } from "@/components/app/print-button";

export default async function StockPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("stock");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const shops = ctx.role === "depot_admin" ? await getShops() : [];
  const shopId = ctx.role === "depot_admin" ? (param(sp, "shop") ?? ctx.depot.id) : ctx.shop.id;
  const shop = shops.find((s) => s.id === shopId);
  const lowOnly = param(sp, "view") === "low";

  const [products, balances, defaultReorder] = await Promise.all([
    getProducts([ctx.depot.id, shopId], true),
    getBalances(shopId),
    getRule<number>("default_reorder_level", shopId),
  ]);
  const rows = products
    .map((p) => {
      const b = balances.get(p.id);
      const level = p.reorder_level ?? defaultReorder ?? 0;
      const saleable = b?.saleable_qty ?? 0;
      return {
        p,
        saleable,
        returned: b?.returned_qty ?? 0,
        damaged: b?.damaged_qty ?? 0,
        value: b?.saleable_value_paisa ?? 0,
        status: saleable <= 0 ? "out" : saleable <= level ? "low" : null,
        tracked: Boolean(b),
      };
    })
    .filter((r) => r.tracked || r.p.owner_shop_id === shopId)
    .filter((r) => !lowOnly || r.status);
  const totalValue = rows.reduce((a, r) => a + r.value, 0);

  return (
    <>
      <PageHeader title={t("title")} description={`${shop?.name ?? ctx.shop.name} · ${t("description")}`} actions={<PrintButton />} />
      <Toolbar meta={tc("rows", { count: rows.length })}>
        {ctx.role === "depot_admin" && <ShopFilter shops={shops} value={shopId} allowAll={false} />}
        <TabFilter paramName="view" value={lowOnly ? "low" : "all"} options={[{ value: "all", label: tc("all") }, { value: "low", label: t("lowOnly") }]} />
      </Toolbar>
      <DataList
        rows={rows}
        rowKey={(r) => r.p.id}
        href={(r) => `/stock/${r.p.id}?shop=${shopId}`}
        empty={<EmptyState title={t("empty")} />}
        footer={<span className="flex justify-between"><span>{t("totalValue")}</span><Money paisa={totalValue} /></span>}
        mobile={(r) => ({
          title: r.p.name,
          subtitle: `${t("returned")} ${r.returned} · ${t("damaged")} ${r.damaged}`,
          right: <span className={r.status === "out" ? "text-danger-text" : r.status === "low" ? "text-warning-text" : ""}>{r.saleable}</span>,
          rightSub: <Money paisa={r.value} />,
        })}
        columns={[
          { key: "name", header: tc("product"), cell: (r) => r.p.name },
          { key: "saleable", header: t("saleable"), align: "right", cell: (r) => r.saleable },
          { key: "returned", header: t("returned"), align: "right", cell: (r) => r.returned },
          { key: "damaged", header: t("damaged"), align: "right", cell: (r) => r.damaged },
          { key: "value", header: t("value"), align: "right", cell: (r) => <Money paisa={r.value} /> },
          { key: "status", header: tc("status"), cell: (r) => (r.status ? <StatusBadge status={r.status} /> : null) },
        ]}
      />
    </>
  );
}
