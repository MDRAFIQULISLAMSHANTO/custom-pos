import { getTranslations } from "next-intl/server";
import { ClipboardCheck } from "@/components/icons";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { getDates } from "@/lib/server-dates";
import type { OpeningStatus, Shop } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/card-section";
import { EmptyState } from "@/components/app/empty-state";
import { Badge } from "@/components/ui/badge";
import { OpeningChecklist } from "./opening-forms";

export async function generateMetadata() {
  const t = await getTranslations("opening");
  return { title: t("title") };
}

type Balance = { due_paisa: number };

export default async function OpeningPage() {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("opening");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const depot = ctx.role === "depot_admin";
  const supabase = await db();
  const [status, shopRows, suppliers, shopDues] = await Promise.all([
    rpc<OpeningStatus>("opening_status", { p_shop_id: ctx.shop.id }),
    depot ? supabase.from("shops").select("*").neq("type", "depot").eq("needs_opening", true).order("name") : null,
    ctx.shop.type === "partnership" ? null : rpc<Balance[]>("suppliers_list", { p_shop_id: ctx.shop.id }),
    depot ? rpc<Balance[]>("shop_dues") : null,
  ]);
  const parts = (rows: Balance[] | null) => rows ? {
    owed: rows.reduce((a, r) => a + Math.max(0, Number(r.due_paisa)), 0),
    advance: rows.reduce((a, r) => a + Math.max(0, -Number(r.due_paisa)), 0),
  } : undefined;
  const shops = (shopRows?.data ?? []) as Shop[];
  const signed = Boolean(status?.signed_at);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="flex flex-col gap-4">
        {status && !signed && !status.needs_opening && !depot ? (
          <EmptyState icon={<ClipboardCheck className="size-6" aria-hidden />} title={t("notNeeded")} description={t("notNeededBody")} />
        ) : status && (
          <>
            {signed && (
              <Section title={t("signedTitle")}>
                <p className="text-sm">{t("signedBy", { name: status.signed_by ?? "—", time: formatDateTime(status.signed_at!) })}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t("signedBody")}</p>
              </Section>
            )}
            <OpeningChecklist shopId={ctx.shop.id} status={status} split={signed ? {} : { supplier_due: parts(suppliers), shops_due: parts(shopDues) }} readOnly={signed || ctx.shop.status !== "active"} />
          </>
        )}
        {depot && (
          <Section title={t("shopsTitle")} bodyClassName="p-0">
            {shops.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("shopsEmpty")}</p> : (
              <ul className="divide-y">
                {shops.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm md:px-6">
                    <span className="flex min-w-0 flex-col">
                      <span className="font-medium wrap-break-word">{s.name}</span>
                      <span className="text-xs text-muted-foreground">{tc(`shopType.${s.type}`)}</span>
                    </span>
                    {s.opening_signed_at
                      ? <Badge variant="success">{t("signedOn", { time: formatDateTime(s.opening_signed_at) })}</Badge>
                      : <Badge variant="warning">{t("waiting")}</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
      </div>
    </>
  );
}
