import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Printer, Search, Upload } from "lucide-react";
import { requireRole } from "@/lib/session";
import { db, getBalances, getProducts, getRule } from "@/lib/data";
import { param, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { TabFilter } from "@/components/app/filters";
import { Toolbar } from "@/components/app/card-section";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProductFormButton } from "./product-form";
import type { Company, Product } from "@/lib/types";

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("products");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const isOwn = ctx.shop.type === "own_business";
  const tab = isOwn && param(sp, "tab") === "own" ? "own" : "depot";
  const owner = tab === "own" ? ctx.shop.id : ctx.depot.id;
  const canEdit = (ctx.role === "depot_admin" && owner === ctx.depot.id) || (isOwn && tab === "own");
  const showCost = canEdit;
  const q = (param(sp, "q") ?? "").trim().toLowerCase();

  const supabase = await db();
  const [products, balances, defaultReorder, { data: companyRows }] = await Promise.all([
    getProducts([owner], true),
    getBalances(ctx.shop.id),
    getRule<number>("default_reorder_level", ctx.shop.id),
    supabase.from("companies").select("id, name, is_active").order("created_at"),
  ]);
  const companies = (companyRows ?? []) as Company[];
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  const filtered = q ? products.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode ?? "").includes(q)) : products;
  const stockOf = (p: Product) => balances.get(p.id)?.saleable_qty ?? 0;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={!canEdit ? t("pricesLocked") : undefined}
        actions={
          <>
            <Button variant="outline" asChild><Link href="/products/labels"><Printer /> {t("printLabels")}</Link></Button>
            {canEdit && <Button variant="outline" asChild><Link href={`/products/import?owner=${owner}`}><Upload /> {t("importCsv")}</Link></Button>}
            {canEdit && <ProductFormButton defaultReorder={defaultReorder ?? 0} ownerShopId={owner} companies={companies} />}
          </>
        }
      />
      {isOwn && (
        <TabFilter value={tab} options={[{ value: "depot", label: t("depotCatalogue") }, { value: "own", label: t("ownProducts") }]} />
      )}
      <Toolbar meta={tc("rows", { count: filtered.length })}>
        <form>
          {isOwn && <input type="hidden" name="tab" value={tab} />}
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
            <Input name="q" defaultValue={q} placeholder={t("searchPlaceholder")} aria-label={tc("search")} className="h-11 pl-9" />
          </div>
        </form>
      </Toolbar>
      <DataList
        rows={filtered}
        rowKey={(p) => p.id}
        empty={<EmptyState title={t("empty")} action={canEdit ? <ProductFormButton defaultReorder={defaultReorder ?? 0} ownerShopId={owner} companies={companies} /> : undefined} />}
        mobile={(p) => ({
          title: p.name,
          subtitle: [p.company_id ? companyName.get(p.company_id) : null, p.barcode ?? "—", tc("pieces", { count: stockOf(p) })].filter(Boolean).join(" · "),
          right: <Money paisa={p.retail_price_paisa} />,
          rightSub: canEdit ? <ProductFormButton defaultReorder={defaultReorder ?? 0} ownerShopId={owner} companies={companies} product={p} compact /> : undefined,
        })}
        columns={[
          { key: "name", header: t("name"), cell: (p) => (
            <span className="flex items-center gap-2">{p.name}{!p.is_active && <Badge variant="muted">{t("inactive")}</Badge>}</span>
          ) },
          { key: "company", header: t("company"), cell: (p) => <span className="text-xs">{(p.company_id && companyName.get(p.company_id)) || "—"}</span> },
          { key: "barcode", header: t("barcode"), cell: (p) => <span className="font-mono text-xs">{p.barcode ?? "—"}</span> },
          ...(showCost ? [{ key: "purchase", header: t("purchasePrice"), align: "right" as const, cell: (p: Product) => <Money paisa={p.purchase_price_paisa} /> }] : []),
          { key: "wholesale", header: t("wholesalePrice"), align: "right", cell: (p) => <Money paisa={p.wholesale_price_paisa} /> },
          { key: "retail", header: t("retailPrice"), align: "right", cell: (p) => <Money paisa={p.retail_price_paisa} /> },
          { key: "stock", header: t("stock"), align: "right", cell: (p) => {
            const q = stockOf(p);
            return <span className={q <= 0 ? "text-danger-text font-semibold" : undefined}>{q}</span>;
          } },
          ...(canEdit ? [{ key: "edit", header: "", align: "right" as const, cell: (p: Product) => <ProductFormButton defaultReorder={defaultReorder ?? 0} ownerShopId={owner} companies={companies} product={p} compact /> }] : []),
        ]}
      />
    </>
  );
}
