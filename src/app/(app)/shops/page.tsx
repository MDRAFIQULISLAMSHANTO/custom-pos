import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { rpc } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Money } from "@/components/app/money";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/app/status-badge";
import { NewShopButton } from "./shop-forms";
import { db } from "@/lib/data";

type Due = { shop_id: string; shop_name: string; shop_type: string; due_paisa: number; last_payment_at: string | null };
type ShopRow = { id: string; code: string; expires_at: string | null; paused_at: string | null; is_active: boolean };
type Expiring = { shop_id: string; status: string };

/**
 * Why a shop is shut, in the order that decides it: a shop closed for good is
 * not expired, and a paused one has not run out of subscription. `shop_status`
 * reports every one of those as 'locked', which is true of the access and
 * useless on a list, so the two the depot did on purpose are named here.
 * Anything else comes from the server, which owns the grace rule.
 */
function statusOf(m: ShopRow | undefined, reported: Map<string, string>) {
  if (!m) return null;
  if (!m.is_active) return "closed";
  if (m.paused_at) return "paused";
  return reported.get(m.id) ?? "active";
}

export default async function ShopsPage() {
  await requireRole("depot_admin");
  const t = await getTranslations("shops");
  const tc = await getTranslations("common");
  const supabase = await db();
  const [dues, { data: shops }, expiring] = await Promise.all([
    rpc<Due[]>("shop_dues"),
    supabase.from("shops").select("id, code, expires_at, paused_at, is_active"),
    rpc<Expiring[]>("expiring_shops"),
  ]);
  const meta = new Map(((shops ?? []) as ShopRow[]).map((s) => [s.id, s]));
  // Only the shops at or past expiry are reported; the rest are active.
  const reported = new Map((expiring ?? []).map((e) => [e.shop_id, e.status]));
  const rows = dues ?? [];
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<NewShopButton />} />
      <DataList
        rows={rows}
        rowKey={(r) => r.shop_id}
        href={(r) => `/shops/${r.shop_id}`}
        footer={<span className="flex justify-between"><span>{t("due")}</span><Money paisa={rows.reduce((a, r) => a + Number(r.due_paisa), 0)} /></span>}
        mobile={(r) => ({
          title: r.shop_name,
          subtitle: `${tc(`shopType.${r.shop_type}` as never)} · ${meta.get(r.shop_id)?.code ?? ""}`,
          right: <Money paisa={Number(r.due_paisa)} />,
          rightSub: (() => {
            const st = statusOf(meta.get(r.shop_id), reported);
            if (st && st !== "active") return <StatusBadge status={st} />;
            const on = meta.get(r.shop_id)?.expires_at;
            return on ? formatDate(on) : undefined;
          })(),
        })}
        columns={[
          { key: "name", header: t("name"), cell: (r) => r.shop_name },
          { key: "code", header: t("code"), cell: (r) => <span className="font-mono text-xs">{meta.get(r.shop_id)?.code}</span> },
          { key: "type", header: t("type"), cell: (r) => <Badge variant="muted">{tc(`shopType.${r.shop_type}` as never)}</Badge> },
          {
            key: "status",
            header: tc("status"),
            cell: (r) => {
              const st = statusOf(meta.get(r.shop_id), reported);
              return st ? <StatusBadge status={st} /> : null;
            },
          },
          { key: "expiry", header: t("expiry"), cell: (r) => (meta.get(r.shop_id)?.expires_at ? formatDate(meta.get(r.shop_id)!.expires_at!) : t("noExpiry")) },
          { key: "last", header: t("lastPayment"), cell: (r) => (r.last_payment_at ? formatDate(r.last_payment_at) : "—") },
          { key: "due", header: t("due"), align: "right", cell: (r) => <Money paisa={Number(r.due_paisa)} /> },
        ]}
      />
    </>
  );
}
