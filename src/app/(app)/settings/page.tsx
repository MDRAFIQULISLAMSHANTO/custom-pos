import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, getCategories, getCompanies, getUnits } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { ApprovalPinForm, GlobalRules, PasswordForm } from "./settings-forms";
import { DemoData, type DemoStatus } from "./demo-data";
import { ProductGroups, type ProductGroupRow } from "./product-groups";

const GLOBAL_RULES = [
  { key: "partnership_profit_share_pct", kind: "number" as const },
  { key: "partnership_billing_mode", kind: "choice" as const, options: ["after_sale", "on_arrival"] },
  { key: "expiry_grace_days", kind: "number" as const },
  { key: "own_business_prices_own_products", kind: "choice" as const, options: ["true", "false"] },
  { key: "default_reorder_level", kind: "number" as const },
  { key: "due_permanent_only", kind: "choice" as const, options: ["true", "false"] },
  { key: "incentive_mode", kind: "choice" as const, options: ["free_item"] },
  { key: "customer_returns_enabled", kind: "choice" as const, options: ["true", "false"] },
  { key: "staff_discount_enabled", kind: "choice" as const, options: ["false", "true"] },
  { key: "offline_mode", kind: "choice" as const, options: ["false", "true"] },
  { key: "depot_visibility_own_business", kind: "choice" as const, options: ["depot_products_only", "everything"] },
  { key: "cash_shift_required", kind: "choice" as const, options: ["false", "true"] },
  { key: "cash_drawers", kind: "number" as const },
  { key: "opening_signoff_required", kind: "choice" as const, options: ["true", "false"] },
  { key: "idle_lock_minutes", kind: "number" as const },
  { key: "session_timeout_minutes", kind: "number" as const },
];

export default async function SettingsPage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("settings");
  const ts = await getTranslations("shops");
  const tc = await getTranslations("common");
  let values: Record<string, unknown> = {};
  let demo: DemoStatus | null = null;
  let companies: ProductGroupRow[] = [];
  let categories: ProductGroupRow[] = [];
  let units: ProductGroupRow[] = [];
  let opened: string | null = null;
  if (ctx.role === "shop_admin") {
    const supabase = await db();
    const { data } = await supabase.from("shops").select("created_at").eq("id", ctx.shop.id).maybeSingle();
    opened = (data as { created_at: string } | null)?.created_at ?? null;
  }
  if (ctx.role === "depot_admin") {
    const supabase = await db();
    const [{ data }, { data: status }, companyList, categoryList, unitList, { data: products }] = await Promise.all([
      supabase.from("business_rules").select("key, value").is("shop_id", null),
      supabase.rpc("demo_status"),
      getCompanies(),
      getCategories(),
      getUnits(),
      // Every product the depot can see: the shops' own ones are filed in the same categories.
      supabase.from("products").select("company_id, category_id, unit"),
    ]);
    values = Object.fromEntries(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
    demo = (status as DemoStatus | null) ?? null;
    const filed = (products ?? []) as { company_id: string | null; category_id: string | null; unit: string }[];
    companies = companyList.map((c) => ({ ...c, products: filed.filter((p) => p.company_id === c.id).length }));
    categories = categoryList.map((c) => ({ ...c, products: filed.filter((p) => p.category_id === c.id).length }));
    units = unitList.map((u) => ({ ...u, products: filed.filter((p) => p.unit === u.name).length }));
  }
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="flex flex-col gap-4">
        {ctx.role === "shop_admin" && (
          // Feedback 9: the shop sees when it opened and when its subscription ends.
          <Section id="shop" title={t("shopTitle")}>
            <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
              <div><dt className="meta-label">{ts("name")}</dt><dd>{ctx.shop.name}</dd></div>
              <div><dt className="meta-label">{ts("type")}</dt><dd>{tc(`shopType.${ctx.shop.type}`)}</dd></div>
              <div><dt className="meta-label">{ts("openedOn")}</dt><dd>{opened ? formatDate(opened) : "—"}</dd></div>
              <div><dt className="meta-label">{ts("expiry")}</dt><dd>{ctx.shop.expiresAt ? formatDate(ctx.shop.expiresAt) : ts("noExpiry")}</dd></div>
            </dl>
          </Section>
        )}
        <Section title={t("pinTitle")}>
          <p className="mb-2 text-sm text-muted-foreground">{t("pinBody")}</p>
          <p className="mb-4 text-sm font-medium">{ctx.hasApprovalPin ? t("pinSet") : t("pinNotSet")}</p>
          <ApprovalPinForm />
        </Section>
        <Section id="password" title={t("passwordTitle")}>
          <p className="mb-4 text-sm text-muted-foreground">{t("passwordBody")}</p>
          <PasswordForm />
        </Section>
        {ctx.role === "depot_admin" && (
          <Section id="companies" title={t("companies.title")}>
            <ProductGroups kind="companies" rows={companies} />
          </Section>
        )}
        {ctx.role === "depot_admin" && (
          <Section id="categories" title={t("categories.title")}>
            <ProductGroups kind="categories" rows={categories} />
          </Section>
        )}
        {ctx.role === "depot_admin" && (
          <Section id="units" title={t("units.title")}>
            <ProductGroups kind="units" rows={units} />
          </Section>
        )}
        {ctx.role === "depot_admin" && (
          <Section title={t("rulesTitle")}>
            <p className="mb-4 text-sm text-muted-foreground">{t("rulesBody")}</p>
            <GlobalRules defs={GLOBAL_RULES} values={values} />
          </Section>
        )}
        {demo && (
          <Section id="demo-data" title={t("demo.title")}>
            <DemoData status={demo} />
          </Section>
        )}
      </div>
    </>
  );
}
