import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { getBalances, getCategories, getCompanies, getProducts, getRule, getUnits } from "@/lib/data";
import { param, pick, searchTerm, type SearchParams } from "@/lib/params";
import { formatDateTime, todayDhaka } from "@/lib/dates";
import { toTakaInput } from "@/lib/money";
import { asText, type CsvCell } from "@/lib/csv";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, SelectFilter, TabFilter } from "@/components/app/filters";
import { PrintExportMenu } from "@/components/app/print-export-menu";
import { Badge } from "@/components/ui/badge";
import { ProductFormButton } from "./product-form";
import type { Product } from "@/lib/types";

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("products");
  const tc = await getTranslations("common");
  const ts = await getTranslations("status");
  const sp = await searchParams;
  const isOwn = ctx.shop.type === "own_business";
  const tab = isOwn && param(sp, "tab") === "own" ? "own" : "depot";
  const owner = tab === "own" ? ctx.shop.id : ctx.depot.id;
  const canEdit = (ctx.role === "depot_admin" && owner === ctx.depot.id) || (isOwn && tab === "own");
  const showCost = canEdit;

  const [products, balances, reorderRule, companies, categories, units] = await Promise.all([
    getProducts([owner], true),
    getBalances(ctx.shop.id),
    getRule<number>("default_reorder_level", ctx.shop.id),
    getCompanies(),
    getCategories(),
    getUnits(),
  ]);
  const defaultReorder = reorderRule ?? 0;
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const stockOf = (p: Product) => balances.get(p.id)?.saleable_qty ?? 0;

  const q = searchTerm(sp).toLowerCase();
  const category = param(sp, "category") ?? null;
  const company = param(sp, "company") ?? null;
  const status = pick(sp, "status", ["active", "inactive"]);
  const level = pick(sp, "stock", ["in", "low", "out"]);
  const onLevel = (p: Product) => {
    const n = stockOf(p);
    if (level === "in") return n > 0;
    if (level === "out") return n <= 0;
    return n <= (p.reorder_level ?? defaultReorder);
  };
  const rows = products
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.barcode ?? "").toLowerCase().includes(q))
    .filter((p) => !category || (category === "none" ? !p.category_id : p.category_id === category))
    .filter((p) => !company || (company === "none" ? !p.company_id : p.company_id === company))
    .filter((p) => !status || p.is_active === (status === "active"))
    .filter((p) => !level || onLevel(p));
  const filtered = Boolean(q || category || company || status || level);

  // Column names match what the import reads, so a file can go out, be edited and come back.
  const csv: CsvCell[][] = [
    ["name", "barcode", "unit", "category", "company", ...(showCost ? ["purchase_price"] : []), "wholesale_price", "retail_price", "reorder_level", "stock", "status"],
    ...rows.map((p): CsvCell[] => [
      p.name, asText(p.barcode), p.unit,
      p.category_id ? categoryName.get(p.category_id) : null,
      p.company_id ? companyName.get(p.company_id) : null,
      ...(showCost ? [toTakaInput(p.purchase_price_paisa)] : []),
      toTakaInput(p.wholesale_price_paisa), toTakaInput(p.retail_price_paisa),
      p.reorder_level, stockOf(p), p.is_active ? "active" : "inactive",
    ]),
  ];
  const form = { defaultReorder, ownerShopId: owner, companies, categories, units };
  const addButton = canEdit ? <ProductFormButton {...form} /> : undefined;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={!canEdit ? t("pricesLocked") : undefined}
        actions={
          <>
            <PrintExportMenu
              filename={`products-${todayDhaka()}.csv`}
              rows={csv}
              links={[
                { href: "/products/labels", label: t("printLabels"), icon: "labels" },
                ...(canEdit ? [{ href: `/products/import?owner=${owner}`, label: t("importCsv"), icon: "import" as const }] : []),
              ]}
            />
            {addButton}
          </>
        }
      />
      <p className="mb-2 hidden text-xs print:block">
        {[ctx.shop.name, tab === "own" ? t("ownProducts") : t("depotCatalogue"), tc("rows", { count: rows.length }), tc("printedAt", { time: formatDateTime(new Date()) })].join(" · ")}
      </p>
      {isOwn && (
        <TabFilter value={tab} options={[{ value: "depot", label: t("depotCatalogue") }, { value: "own", label: t("ownProducts") }]} />
      )}
      <FilterBar search={t("searchPlaceholder")} keys={["category", "company", "stock", "status"]} meta={tc("rows", { count: rows.length })}>
        {categories.length > 0 && (
          <SelectFilter label={tc("category")} paramName="category" value={category} allLabel={tc("allCategories")}
            options={[...categories.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: tc("noCategory") }]} />
        )}
        {companies.length > 0 && (
          <SelectFilter label={t("company")} paramName="company" value={company} allLabel={tc("allCompanies")}
            options={[...companies.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: t("noCompany") }]} />
        )}
        <SelectFilter label={t("stockLevel")} paramName="stock" value={level} allLabel={tc("all")}
          options={[{ value: "in", label: t("inStock") }, { value: "low", label: ts("low") }, { value: "out", label: ts("out") }]} />
        <SelectFilter label={tc("status")} paramName="status" value={status} allLabel={tc("all")}
          options={[{ value: "active", label: t("active") }, { value: "inactive", label: t("inactive") }]} />
      </FilterBar>
      <DataList
        rows={rows}
        rowKey={(p) => p.id}
        empty={filtered ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={addButton} />}
        mobile={(p) => ({
          title: p.is_active ? p.name : `${p.name} · ${t("inactive")}`,
          subtitle: [p.category_id ? categoryName.get(p.category_id) : null, p.barcode ?? "—", tc("pieces", { count: stockOf(p) })].filter(Boolean).join(" · "),
          right: <Money paisa={p.retail_price_paisa} />,
          rightSub: canEdit ? <ProductFormButton {...form} product={p} compact /> : undefined,
        })}
        columns={[
          { key: "name", header: t("name"), cell: (p) => (
            <span className="flex items-center gap-2">{p.name}{!p.is_active && <Badge variant="muted">{t("inactive")}</Badge>}</span>
          ) },
          { key: "category", header: tc("category"), cell: (p) => <span className="text-xs">{(p.category_id && categoryName.get(p.category_id)) || "—"}</span> },
          { key: "company", header: t("company"), cell: (p) => <span className="text-xs">{(p.company_id && companyName.get(p.company_id)) || "—"}</span> },
          { key: "barcode", header: t("barcode"), cell: (p) => <span className="font-mono text-xs">{p.barcode ?? "—"}</span> },
          ...(showCost ? [{ key: "purchase", header: t("purchasePrice"), align: "right" as const, cell: (p: Product) => <Money paisa={p.purchase_price_paisa} /> }] : []),
          { key: "wholesale", header: t("wholesalePrice"), align: "right", cell: (p) => <Money paisa={p.wholesale_price_paisa} /> },
          { key: "retail", header: t("retailPrice"), align: "right", cell: (p) => <Money paisa={p.retail_price_paisa} /> },
          { key: "stock", header: t("stock"), align: "right", cell: (p) => (
            <span className={stockOf(p) <= 0 ? "font-semibold text-danger-text" : undefined}>{stockOf(p)}</span>
          ) },
          ...(canEdit ? [{ key: "edit", header: "", align: "right" as const, className: "print:hidden", cell: (p: Product) => <ProductFormButton {...form} product={p} compact /> }] : []),
        ]}
      />
    </>
  );
}
