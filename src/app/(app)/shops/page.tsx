import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db, rpc } from "@/lib/data";
import { businessDate, daysBetween, todayDhaka } from "@/lib/dates";
import { formatBDT } from "@/lib/money";
import { getDates } from "@/lib/server-dates";
import { pick, searchTerm, type SearchParams } from "@/lib/params";
import { statusOf } from "@/lib/shop-status";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar, SelectFilter } from "@/components/app/filters";
import { Money } from "@/components/app/money";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { NewShopButton } from "./shop-forms";

type Due = { shop_id: string; shop_name: string; shop_type: string; due_paisa: number; last_payment_at: string | null };
type ShopRow = { id: string; code: string; phone: string | null; expires_at: string | null; paused_at: string | null; is_active: boolean };

const SHOW = ["own_business", "partnership", "owing", "ending", "paused", "locked", "closed"];
/** A subscription this close to its end is worth a look. */
const SOON_DAYS = 7;

export default async function ShopsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("depot_admin");
  const t = await getTranslations("shops");
  const tc = await getTranslations("common");
  const ts = await getTranslations("status");
  const { formatDate } = await getDates();
  const supabase = await db();
  const [dues, { data: shops }, expiring, { data: shares }] = await Promise.all([
    rpc<Due[]>("shop_dues"),
    supabase.from("shops").select("id, code, phone, expires_at, paused_at, is_active"),
    rpc<{ shop_id: string; status: string }[]>("expiring_shops"),
    supabase.from("business_rules").select("shop_id, value").eq("key", "partnership_profit_share_pct"),
  ]);
  const meta = new Map(((shops ?? []) as ShopRow[]).map((s) => [s.id, s]));
  // Only the shops at or past expiry are reported; the rest are active.
  const reported = new Map((expiring ?? []).map((e) => [e.shop_id, e.status]));
  const share = new Map(((shares ?? []) as { shop_id: string | null; value: unknown }[]).map((r) => [r.shop_id, r.value]));
  const shareOf = (id: string) => share.get(id) ?? share.get(null) ?? null;
  const today = todayDhaka();
  const status = (r: Due) => statusOf(meta.get(r.shop_id), reported);
  const ending = (r: Due) => {
    const on = meta.get(r.shop_id)?.expires_at;
    return status(r) === "grace" || (status(r) === "active" && Boolean(on) && daysBetween(today, businessDate(new Date(on!))) <= SOON_DAYS);
  };

  const sp = await searchParams;
  const q = searchTerm(sp).toLowerCase();
  const digits = q.replace(/\D/g, "");
  const show = pick(sp, "show", SHOW);
  const shown = (r: Due) => {
    if (!show) return true;
    if (show === "owing") return Number(r.due_paisa) > 0;
    if (show === "ending") return ending(r);
    if (show === "own_business" || show === "partnership") return r.shop_type === show;
    return status(r) === show;
  };
  const rows = (dues ?? []).filter((r) => {
    const m = meta.get(r.shop_id);
    return shown(r) && (!q || r.shop_name.toLowerCase().includes(q) || (m?.code ?? "").includes(q)
      || (digits !== "" && (m?.phone ?? "").replace(/\D/g, "").includes(digits)));
  });

  /** The one thing to know about how the shop works with the depot. */
  const terms = (r: Due) => {
    const st = status(r);
    if (st && st !== "active") return <StatusBadge status={st} />;
    if (r.shop_type === "partnership") {
      const pct = shareOf(r.shop_id);
      return pct === null ? <Badge variant="warning">{t("shareNotSet")}</Badge> : <Badge variant="muted">{t("depotGets", { pct: String(pct) })}</Badge>;
    }
    const on = meta.get(r.shop_id)?.expires_at;
    if (!on) return <Badge variant="muted">{t("noEnd")}</Badge>;
    return ending(r) ? <Badge variant="warning">{t("endsOn", { date: formatDate(on) })}</Badge> : <Badge variant="success">{t("activeUntil", { date: formatDate(on) })}</Badge>;
  };
  const owes = (r: Due) => (Number(r.due_paisa) < 0
    ? <span className="text-sm whitespace-nowrap">{tc("advance")} {formatBDT(-Number(r.due_paisa))}</span>
    : <Money paisa={Number(r.due_paisa)} />);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<NewShopButton />} />
      <FilterBar search={t("searchPlaceholder")} keys={["show"]} meta={t("count", { count: rows.length })}>
        <SelectFilter label={tc("show")} paramName="show" value={show} allLabel={t("allShops")}
          options={[
            { value: "own_business", label: tc("shopType.own_business") },
            { value: "partnership", label: tc("shopType.partnership") },
            { value: "owing", label: t("owing") },
            { value: "ending", label: t("endingSoon") },
            ...["paused", "locked", "closed"].map((v) => ({ value: v, label: ts(v as never) })),
          ]} />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(r) => r.shop_id}
        href={(r) => `/shops/${r.shop_id}`}
        empty={<EmptyState title={tc("noMatch")} />}
        mobile={(r) => ({
          title: r.shop_name,
          subtitle: `${meta.get(r.shop_id)?.code ?? ""} · ${tc(`shopType.${r.shop_type}` as never)}`,
          right: owes(r),
          rightSub: terms(r),
        })}
        columns={[
          { key: "name", header: t("shop"), sort: (r) => r.shop_name, cell: (r) => r.shop_name },
          { key: "code", header: t("codeCol"), sort: (r) => meta.get(r.shop_id)?.code, cell: (r) => <span className="font-display font-medium">{meta.get(r.shop_id)?.code}</span> },
          { key: "type", header: t("type"), sort: (r) => r.shop_type, className: "whitespace-nowrap", cell: (r) => tc(`shopType.${r.shop_type}` as never) },
          { key: "terms", header: t("terms"), sort: (r) => meta.get(r.shop_id)?.expires_at ?? "z", cell: terms },
          { key: "last", header: t("lastPayment"), sort: (r) => r.last_payment_at, className: "whitespace-nowrap", cell: (r) => (r.last_payment_at ? formatDate(r.last_payment_at) : "—") },
          { key: "due", header: t("due"), align: "right", sort: (r) => Number(r.due_paisa), cell: owes },
        ]}
      />
    </>
  );
}
