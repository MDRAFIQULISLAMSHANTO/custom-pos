import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, getProfilesMap } from "@/lib/data";
import { getDates } from "@/lib/server-dates";
import { param, pick, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { Facts } from "@/components/app/card-section";
import { FilterBar, SelectFilter } from "@/components/app/filters";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";

type Movement = { id: string; bucket: string; qty: number; unit_cost_paisa: number; type: string; created_at: string; created_by: string | null; note: string | null };

const BUCKETS = ["saleable", "returned", "damaged"];
const LIMIT = 300;

export default async function ProductMovementsPage({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: SearchParams }) {
  const ctx = await requireRole("depot_admin", "shop_admin");
  const t = await getTranslations("stock");
  const { formatDateTime } = await getDates();
  const tc = await getTranslations("common");
  const { productId } = await params;
  const sp = await searchParams;
  const shopId = ctx.role === "depot_admin" ? (param(sp, "shop") ?? ctx.depot.id) : ctx.shop.id;
  const supabase = await db();
  const [{ data: product }, { data: moves }, people] = await Promise.all([
    supabase.from("products").select("id, name, barcode").eq("id", productId).maybeSingle(),
    supabase.from("stock_movements").select("id, bucket, qty, unit_cost_paisa, type, created_at, created_by, note")
      .eq("shop_id", shopId).eq("product_id", productId).order("created_at", { ascending: false }).limit(LIMIT),
    getProfilesMap(),
  ]);
  if (!product) notFound();
  const all = (moves ?? []) as Movement[];
  const types = [...new Set(all.map((m) => m.type))];
  const type = pick(sp, "type", types);
  const bucket = pick(sp, "bucket", BUCKETS);
  const rows = all.filter((m) => (!type || m.type === type) && (!bucket || m.bucket === bucket));
  const totals = all.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.bucket]: (acc[m.bucket] ?? 0) + m.qty }), {});
  return (
    <>
      <PageHeader
        title={product.name}
        description={t("history")}
        backHref={`/stock?shop=${shopId}`}
        backLabel={t("title")}
      />
      {/* Three balances run together into one sentence read as prose; as facts
          they read as figures. */}
      <Facts
        items={[
          { label: t("saleable"), value: totals.saleable ?? 0 },
          { label: t("returned"), value: totals.returned ?? 0 },
          { label: t("damaged"), value: totals.damaged ?? 0 },
        ]}
      />
      <FilterBar
        keys={["type", "bucket"]}
        meta={tc("rows", { count: rows.length })}
        note={all.length === LIMIT ? tc("latestOnly", { count: LIMIT }) : undefined}
      >
        <SelectFilter label={t("movementLabel")} paramName="type" value={type} allLabel={tc("all")}
          options={types.map((v) => ({ value: v, label: t(`movementType.${v}` as never) }))} />
        <SelectFilter label={t("bucketLabel")} paramName="bucket" value={bucket} allLabel={tc("all")}
          options={BUCKETS.map((v) => ({ value: v, label: tc(`bucket.${v}` as never) }))} />
      </FilterBar>
      <DataList
        sp={sp}
        rows={rows}
        rowKey={(m) => m.id}
        empty={<EmptyState title={all.length ? tc("noMatch") : t("historyEmpty")} />}
        mobile={(m) => ({
          title: t(`movementType.${m.type}` as never),
          subtitle: `${formatDateTime(m.created_at)} · ${tc(`bucket.${m.bucket}` as never)}`,
          right: <span className={m.qty < 0 ? "text-danger-text" : "text-success-text"}>{m.qty > 0 ? `+${m.qty}` : m.qty}</span>,
          rightSub: <Money paisa={m.unit_cost_paisa} />,
        })}
        columns={[
          { key: "time", header: tc("time"), className: "whitespace-nowrap", sort: (m) => m.created_at, cell: (m) => formatDateTime(m.created_at) },
          { key: "type", header: tc("details"), cell: (m) => t(`movementType.${m.type}` as never) },
          { key: "bucket", header: tc("status"), cell: (m) => tc(`bucket.${m.bucket}` as never) },
          { key: "qty", header: tc("qty"), align: "right", sort: (m) => m.qty, cell: (m) => (m.qty > 0 ? `+${m.qty}` : m.qty) },
          { key: "cost", header: tc("cost"), align: "right", cell: (m) => <Money paisa={m.unit_cost_paisa} /> },
          { key: "by", header: tc("by"), cell: (m) => (m.created_by ? (people.get(m.created_by) ?? "—") : "—") },
        ]}
      />
    </>
  );
}
