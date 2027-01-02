import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getBalances, getCategories, getCompanies, getProducts, getRule, getShops } from "@/lib/data";
import { formatBDT, toTakaInput } from "@/lib/money";
import { param, pick, searchTerm, type SearchParams } from "@/lib/params";
import { asText, type CsvCell } from "@/lib/csv";
import { todayDhaka } from "@/lib/dates";
import { PageHeader } from "@/components/app/page-header";
import { PrintExportMenu } from "@/components/app/print-export-menu";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, SelectFilter, ShopFilter } from "@/components/app/filters";
import { RankBars } from "@/components/app/rank-bars";
import { StatusBadge } from "@/components/app/status-badge";

type ByCompany = { company_id: string | null; company_name: string | null; products: number; saleable_qty: number; value_paisa: number };

export default async function StockPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("stock");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const shops = ctx.role === "depot_admin" ? await getShops() : [];
  const shopId = ctx.role === "depot_admin" ? (param(sp, "shop") ?? ctx.depot.id) : ctx.shop.id;
  const shop = shops.find((s) => s.id === shopId);
  const ts = await getTranslations("status");
  const level = pick(sp, "view", ["low", "out"]);
  const category = param(sp, "category") ?? null;
  const q = searchTerm(sp).toLowerCase();
  // Feedback 7: stock company by company. "none" is the products with no company.
  const company = param(sp, "company") ?? null;
  const supabase = await db();

  const [products, balances, defaultReorder, companies, categories, { data: byCompanyRows }] = await Promise.all([
    getProducts([ctx.depot.id, shopId], true),
    getBalances(shopId),
    getRule<number>("default_reorder_level", shopId),
    getCompanies(),
    getCategories(),
    supabase.rpc("stock_by_company", { p_shop_id: shopId }),
  ]);
  const byCompany = (byCompanyRows ?? []) as ByCompany[];
  const companyHref = (id: string | null) => {
    const next = new URLSearchParams();
    if (ctx.role === "depot_admin") next.set("shop", shopId);
    next.set("company", id ?? "none");
    return `/stock?${next.toString()}`;
  };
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
    // "Low" is what needs ordering, so it includes what has already run out.
    .filter((r) => !level || (level === "out" ? r.status === "out" : r.status))
    .filter((r) => !company || (company === "none" ? !r.p.company_id : r.p.company_id === company))
    .filter((r) => !category || (category === "none" ? !r.p.category_id : r.p.category_id === category))
    .filter((r) => !q || r.p.name.toLowerCase().includes(q) || (r.p.barcode ?? "").includes(q));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const filtered = Boolean(level || company || category || q);
  const totalValue = rows.reduce((a, r) => a + r.value, 0);
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  const csv: CsvCell[][] = [
    ["name", "barcode", "category", "company", "saleable", "returned", "damaged", "stock_value", "reorder_level", "status"],
    ...rows.map((r): CsvCell[] => [
      r.p.name, asText(r.p.barcode),
      r.p.category_id ? categoryName.get(r.p.category_id) : null,
      r.p.company_id ? companyName.get(r.p.company_id) : null,
      r.saleable, r.returned, r.damaged, toTakaInput(r.value),
      r.p.reorder_level ?? defaultReorder, r.status ?? "ok",
    ]),
  ];

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<PrintExportMenu filename={`stock-${shop?.code ?? ctx.shop.code}-${todayDhaka()}.csv`} rows={csv} />} />
      <FilterBar
        search={t("searchPlaceholder")}
        pinned={ctx.role === "depot_admin" ? <ShopFilter shops={shops} value={shopId} allowAll={false} /> : undefined}
        keys={["category", "company", "view"]}
        meta={tc("rows", { count: rows.length })}
      >
        {categories.length > 0 && (
          <SelectFilter label={tc("category")} paramName="category" value={category} allLabel={tc("allCategories")}
            options={[...categories.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: tc("noCategory") }]} />
        )}
        {companies.length > 0 && (
          <SelectFilter label={t("company")} paramName="company" value={company} allLabel={t("allCompanies")}
            options={[...companies.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: t("noCompany") }]} />
        )}
        <SelectFilter label={t("level")} paramName="view" value={level} allLabel={tc("all")}
          options={[{ value: "low", label: t("lowOnly") }, { value: "out", label: ts("out") }]} />
      </FilterBar>
      <DataList
        sp={sp}
        printAll
        rows={rows}
        rowKey={(r) => r.p.id}
        href={(r) => `/stock/${r.p.id}?shop=${shopId}`}
        empty={<EmptyState title={filtered ? tc("noMatch") : t("empty")} />}
        footer={<span className="flex justify-between"><span>{company && !category && !level && !q ? t("companyValue") : t("totalValue")}</span><Money paisa={totalValue} /></span>}
        mobile={(r) => ({
          title: r.p.name,
          subtitle: [r.p.category_id ? categoryName.get(r.p.category_id) : null, `${t("returned")} ${r.returned}`, `${t("damaged")} ${r.damaged}`].filter(Boolean).join(" · "),
          right: <span className={r.status === "out" ? "text-danger-text" : r.status === "low" ? "text-warning-text" : ""}>{r.saleable}</span>,
          rightSub: <Money paisa={r.value} />,
        })}
        columns={[
          { key: "name", header: tc("product"), sort: (r) => r.p.name, cell: (r) => r.p.name, below: (r) => r.p.barcode && <span className="block font-mono text-xs text-muted-foreground">{r.p.barcode}</span> },
          { key: "category", header: tc("category"), sort: (r) => r.p.category_id && categoryName.get(r.p.category_id), cell: (r) => (r.p.category_id && categoryName.get(r.p.category_id)) || "—", className: "hidden xl:table-cell print:table-cell" },
          { key: "unit", header: t("unit"), sort: (r) => r.p.unit, cell: (r) => r.p.unit },
          { key: "saleable", header: t("saleable"), align: "right", sort: (r) => r.saleable, cell: (r) => r.saleable },
          { key: "returned", header: t("returned"), align: "right", sort: (r) => r.returned, cell: (r) => r.returned },
          { key: "damaged", header: t("damaged"), align: "right", sort: (r) => r.damaged, cell: (r) => r.damaged },
          { key: "value", header: t("value"), align: "right", sort: (r) => Number(r.value), cell: (r) => <Money paisa={r.value} /> },
          { key: "status", header: tc("status"), sort: (r) => (r.status === "out" ? 0 : r.status === "low" ? 1 : 2), cell: (r) => <StatusBadge status={r.status ?? "ok"} /> },
        ]}
      />
      {companies.length > 0 && !filtered && (
        <RankBars
          id="stock-by-company"
          title={t("byCompany")}
          description={t("byCompanyHint", { total: formatBDT(byCompany.reduce((a, c) => a + Number(c.value_paisa), 0)) })}
          empty={t("empty")}
          limit={8}
          className="mt-4"
          rows={byCompany.map((c) => ({
            key: c.company_id ?? "none",
            label: c.company_name ?? t("noCompany"),
            sub: `${t("productCount", { count: Number(c.products) })} · ${tc("pieces", { count: Number(c.saleable_qty) })}`,
            value: Number(c.value_paisa),
            amount: formatBDT(Number(c.value_paisa)),
            href: companyHref(c.company_id),
          }))}
        />
      )}
    </>
  );
}
