import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { ApprovalPinForm, GlobalRules, PasswordForm } from "./settings-forms";
import { DemoData, type DemoStatus } from "./demo-data";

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
  { key: "idle_lock_minutes", kind: "number" as const },
  { key: "session_timeout_minutes", kind: "number" as const },
];

export default async function SettingsPage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("settings");
  let values: Record<string, unknown> = {};
  let demo: DemoStatus | null = null;
  if (ctx.role === "depot_admin") {
    const supabase = await db();
    const [{ data }, { data: status }] = await Promise.all([
      supabase.from("business_rules").select("key, value").is("shop_id", null),
      supabase.rpc("demo_status"),
    ]);
    values = Object.fromEntries(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
    demo = (status as DemoStatus | null) ?? null;
  }
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="flex flex-col gap-4">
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
