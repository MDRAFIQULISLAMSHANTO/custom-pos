import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { rpc } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { pick, searchTerm, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar, SelectFilter } from "@/components/app/filters";
import { Money } from "@/components/app/money";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/app/status-badge";
import { statusOf } from "@/lib/shop-status";
import { NewShopButton } from "./shop-forms";
import { db } from "@/lib/data";

type Due = { shop_id: string; shop_name: string; shop_type: string; due_paisa: number; last_payment_at: string | null };
type ShopRow = { id: string; code: string; phone: string | null; expires_at: string | null; paused_at: string | null; is_active: boolean; created_at: string };
type Expiring = { shop_id: string; status: string };

const STATUSES = ["active", "grace", "paused", "locked", "closed"];
const TYPES = ["own_business", "partnership"];

export default async function ShopsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("depot_admin");
  const t = await getTranslations("shops");
  const tc = await getTranslations("common");
  const supabase = await db();
  const [dues, { data: shops }, expiring] = await Promise.all([
    rpc<Due[]>("shop_dues"),
    supabase.from("shops").select("id, code, phone, expires_at, paused_at, is_active, created_at"),
    rpc<Expiring[]>("expiring_shops"),
  ]);
  const meta = new Map(((shops ?? []) as ShopRow[]).map((s) => [s.id, s]));
  // Only the shops at or past expiry are reported; the rest are active.
  const reported = new Map((expiring ?? []).map((e) => [e.shop_id, e.status]));
  const ts = await getTranslations("status");
  const sp = await searchParams;
  const q = searchTerm(sp).toLowerCase();
  const digits = q.replace(/\D/g, "");
  const type = pick(sp, "type", TYPES);
  const status = pick(sp, "status", STATUSES);
  const rows = (dues ?? []).filter((r) => {
    const m = meta.get(r.shop_id);
    const found = r.shop_name.toLowerCase().includes(q) || (m?.code ?? "").includes(q)
      || (digits !== "" && (m?.phone ?? "").replace(/\D/g, "").includes(digits));
    return (!q || found) && (!type || r.shop_type === type) && (!status || statusOf(m, reported) === status);
  });
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<NewShopButton />} />
      <FilterBar search={t("searchPlaceholder")} keys={["type", "status"]} meta={tc("rows", { count: rows.length })}>
        <SelectFilter label={t("type")} paramName="type" value={type} allLabel={tc("all")}
          options={TYPES.map((v) => ({ value: v, label: tc(`shopType.${v}` as never) }))} />
        <SelectFilter label={tc("status")} paramName="status" value={status} allLabel={tc("all")}
          options={STATUSES.map((v) => ({ value: v, label: ts(v as never) }))} />
      </FilterBar>
      <DataList
        rows={rows}
        rowKey={(r) => r.shop_id}
        href={(r) => `/shops/${r.shop_id}`}
        empty={<EmptyState title={tc("noMatch")} />}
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
          { key: "opened", header: t("openedOn"), cell: (r) => { const on = meta.get(r.shop_id)?.created_at; return on ? formatDate(on) : "—"; } },
          { key: "expiry", header: t("expiry"), cell: (r) => (meta.get(r.shop_id)?.expires_at ? formatDate(meta.get(r.shop_id)!.expires_at!) : t("noExpiry")) },
          { key: "last", header: t("lastPayment"), cell: (r) => (r.last_payment_at ? formatDate(r.last_payment_at) : "—") },
          { key: "due", header: t("due"), align: "right", cell: (r) => <Money paisa={Number(r.due_paisa)} /> },
        ]}
      />
    </>
  );
}
