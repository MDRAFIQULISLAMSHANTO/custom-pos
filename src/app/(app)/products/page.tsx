import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Upload } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, getBalances, getCategories, getCompanies, getProducts, getRule, getUnits } from "@/lib/data";
import { param, pick, searchTerm, type SearchParams } from "@/lib/params";
import { todayDhaka } from "@/lib/dates";
import { getDates } from "@/lib/server-dates";
import { toTakaInput } from "@/lib/money";
import { withParam } from "@/lib/list-view";
import { asText, type CsvCell } from "@/lib/csv";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { FilterBar, SelectFilter, TabFilter } from "@/components/app/filters";
import { PrintExportMenu } from "@/components/app/print-export-menu";
import { Notice } from "@/components/app/notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProductFormButton } from "./product-form";
import { ProductPanel, type PricePoint } from "./product-panel";
import type { Product } from "@/lib/types";

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("products");
  const { formatDateTime } = await getDates();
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
  const coded = pick(sp, "barcode", ["none"]);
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
    .filter((p) => !coded || !p.barcode)
    .filter((p) => !level || onLevel(p));
  const filtered = Boolean(q || category || company || status || level || coded);
  const uncoded = products.filter((p) => p.is_active && !p.barcode).length;

  const opened = products.find((p) => p.id === param(sp, "product"));
  const supabase = await db();
  const { data: history } = opened
    ? await supabase.from("product_price_history")
        .select(`id, effective_from, wholesale_price_paisa, retail_price_paisa${showCost ? ", purchase_price_paisa" : ""}`)
        .eq("product_id", opened.id).order("effective_from", { ascending: false }).limit(12)
    : { data: null };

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
        description={canEdit ? t("description") : t("pricesLocked")}
        actions={
          <>
            <PrintExportMenu
              filename={`products-${todayDhaka()}.csv`}
              rows={csv}
              links={[{ href: "/products/labels", label: t("printLabels"), icon: "labels" }]}
            />
            {canEdit && <Button variant="outline" asChild><Link href={`/products/import?owner=${owner}`}><Upload /> {t("importShort")}</Link></Button>}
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
      {uncoded > 0 && !coded && (
        <Notice tone="neutral" className="mb-4 print:hidden" action={<Link href={withParam({ tab: sp.tab }, { barcode: "none" })} className="text-action self-center">{t("showThem")}</Link>}>{t("noBarcodeCount", { count: uncoded })}</Notice>
      )}
      <FilterBar search={t("searchPlaceholder")} keys={["category", "company", "stock", "status", "barcode"]} meta={tc("rows", { count: rows.length })}>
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
        <SelectFilter label={t("barcode")} paramName="barcode" value={coded} allLabel={tc("all")}
          options={[{ value: "none", label: t("labels.noBarcode") }]} />
      </FilterBar>
      <DataList
        sp={sp}
        printAll
        rows={rows}
        rowKey={(p) => p.id}
        href={(p) => withParam(sp, { product: p.id })}
        empty={filtered ? <EmptyState title={tc("noMatch")} /> : <EmptyState title={t("empty")} action={addButton} />}
        mobile={(p) => ({
          title: p.is_active ? p.name : `${p.name} · ${t("inactive")}`,
          subtitle: [p.category_id ? categoryName.get(p.category_id) : null, p.barcode ?? t("labels.noBarcode"), tc("pieces", { count: stockOf(p) })].filter(Boolean).join(" · "),
          right: <Money paisa={p.retail_price_paisa} />,
        })}
        columns={[
          { key: "name", header: tc("product"), sort: (p) => p.name, cell: (p) => p.name, below: (p) => (
            <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className={p.barcode ? "font-mono" : undefined}>{p.barcode ?? t("labels.noBarcode")}</span>
              {!p.is_active && <Badge variant="muted">{t("inactive")}</Badge>}
            </span>
          ) },
          { key: "company", header: t("company"), sort: (p) => p.company_id && companyName.get(p.company_id), cell: (p) => (p.company_id && companyName.get(p.company_id)) || "—", className: "hidden xl:table-cell print:table-cell" },
          { key: "category", header: tc("category"), sort: (p) => p.category_id && categoryName.get(p.category_id), cell: (p) => (p.category_id && categoryName.get(p.category_id)) || "—" },
          { key: "unit", header: t("unit"), sort: (p) => p.unit, cell: (p) => p.unit },
          ...(showCost ? [{ key: "purchase", header: t("cost"), align: "right" as const, sort: (p: Product) => Number(p.purchase_price_paisa), cell: (p: Product) => <Money paisa={p.purchase_price_paisa} /> }] : []),
          { key: "wholesale", header: t("wholesale"), align: "right", sort: (p) => Number(p.wholesale_price_paisa), cell: (p) => <Money paisa={p.wholesale_price_paisa} /> },
          { key: "retail", header: t("retail"), align: "right", sort: (p) => Number(p.retail_price_paisa), cell: (p) => <Money paisa={p.retail_price_paisa} /> },
          { key: "stock", header: t("stock"), align: "right", sort: stockOf, cell: (p) => (
            <span className={stockOf(p) <= 0 ? "font-semibold text-danger-text" : undefined}>{stockOf(p)}</span>
          ) },
        ]}
      />
      {opened && (
        <ProductPanel
          key={opened.id}
          product={opened}
          company={(opened.company_id && companyName.get(opened.company_id)) || null}
          category={(opened.category_id && categoryName.get(opened.category_id)) || null}
          managedBy={tab === "own" ? ctx.shop.name : t("theDepot")}
          stock={stockOf(opened)}
          history={(history ?? []) as unknown as PricePoint[]}
          showCost={showCost}
          edit={canEdit ? <ProductFormButton {...form} product={opened} named /> : undefined}
        />
      )}
    </>
  );
}
